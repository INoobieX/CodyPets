import { emit, listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { availableMonitors, cursorPosition, getCurrentWindow, LogicalSize, PhysicalPosition } from "@tauri-apps/api/window";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import {
  EVENTS,
  getAutoHide,
  getBubbles,
  getLayout,
  getScale,
  getSelectedPet,
  loadIndex,
  loadPet,
  slotWidth,
  windowHeight,
  type ClaudeEvent,
  type PetManifest,
  type PetState,
} from "./shared";

/**
 * Fenster-Rollen:
 *  - Das Hauptfenster ("pet", slot 0) ist der Controller: es kennt alle Sessions, verteilt Pets und Slots
 *    und zeichnet im Modus "row" alle Pets nebeneinander.
 *  - Im Modus "single" öffnet der Controller für jede weitere Session ein eigenes Fenster
 *    ("pet-N", index.html?slot=N), das nur sein Pet anzeigt.
 */
const MAX_SLOTS = 12;
/** Längster Session-Name im Tooltip (passt in max. 2 Zeilen, ohne oben aus dem Fenster zu ragen). */
const MAX_NAME = 32;
const params = new URLSearchParams(location.search);
const slotIdx = Number(params.get("slot") ?? 0);
const isController = slotIdx === 0;
const win = getCurrentWindow();
const rowEl = document.getElementById("row") as HTMLDivElement;

interface SlotData {
  sid: string;
  petId: string;
  state: PetState;
  bubble: string;
  name: string;
}

// ------------------------------------------------------------------ Manifeste
const manifests = new Map<string, PetManifest>();
async function getManifest(id: string): Promise<PetManifest> {
  let m = manifests.get(id);
  if (!m) {
    try {
      m = await loadPet(id);
    } catch {
      m = await getManifest("cody");
    }
    manifests.set(id, m);
  }
  return m;
}

// ------------------------------------------------------------------ Ein Pet (Sprite, Sprechblase, Name beim Hovern)
let down: { x: number; y: number; view: SlotView } | null = null;
let dragging = false;

class SlotView {
  el = document.createElement("div");
  private sprite = document.createElement("div");
  private bubble = document.createElement("div");
  private tip = document.createElement("div");
  private m: PetManifest | null = null;
  private state: PetState = "idle";
  private frame = 0;
  private timer: number | undefined;
  private hoverTimer: number | undefined;
  data: SlotData | null = null;

  constructor(private onAck: (sid: string) => void) {
    this.el.className = "slot";
    this.sprite.className = "sprite";
    this.bubble.className = "bubble";
    this.tip.className = "tip";
    this.el.append(this.tip, this.bubble, this.sprite);

    this.sprite.addEventListener("mousedown", (ev) => {
      if (ev.button !== 0) return;
      down = { x: ev.screenX, y: ev.screenY, view: this };
      dragging = false;
      this.hideTip();
    });
    this.sprite.addEventListener("mouseenter", () => {
      window.clearTimeout(this.hoverTimer);
      this.hoverTimer = window.setTimeout(() => {
        if (down || !this.data?.name) return;
        this.tip.textContent = this.data.name;
        this.el.classList.add("tipping");
      }, 600);
    });
    this.sprite.addEventListener("mouseleave", () => this.hideTip());
  }

  ack() {
    if (this.data?.sid) this.onAck(this.data.sid);
  }

  private hideTip() {
    window.clearTimeout(this.hoverTimer);
    this.el.classList.remove("tipping");
  }

  async update(d: SlotData) {
    this.data = d;
    const m = await getManifest(d.petId);
    const petChanged = m !== this.m;
    this.m = m;
    if (petChanged) this.sprite.style.backgroundImage = `url(/${m.id}/${m.sheet})`;

    const w = slotWidth(getScale());
    this.el.style.width = `${w}px`;
    this.bubble.style.maxWidth = `${w - 8}px`;
    this.tip.style.maxWidth = `${w - 8}px`;
    this.bubble.textContent = d.bubble;
    this.bubble.classList.toggle("show", !!d.bubble && getBubbles());
    if (!d.name) this.hideTip();

    if (petChanged || d.state !== this.state) {
      this.state = d.state;
      this.restart();
    } else {
      this.applySprite();
    }
  }

  applySprite() {
    if (!this.m) return;
    const scale = getScale();
    const [fw, fh] = this.m.frame;
    const st = this.m.states[this.state] ?? this.m.states.idle;
    const cols = Math.max(...Object.values(this.m.states).map((s) => s.frames));
    const rows = Object.keys(this.m.states).length;
    const s = this.sprite.style;
    s.width = `${fw * scale}px`;
    s.height = `${fh * scale}px`;
    s.backgroundSize = `${fw * cols * scale}px ${fh * rows * scale}px`;
    s.backgroundPosition = `${-this.frame * fw * scale}px ${-st.row * fh * scale}px`;
    this.tip.style.bottom = `${fh * scale + 14}px`;
    this.tip.style.transform = "translateX(-50%)";
  }

  private restart() {
    window.clearInterval(this.timer);
    if (!this.m) return;
    const st = this.m.states[this.state] ?? this.m.states.idle;
    this.frame = 0;
    this.applySprite();
    this.timer = window.setInterval(() => {
      this.frame = (this.frame + 1) % st.frames;
      this.applySprite();
    }, 1000 / st.fps);
  }

  destroy() {
    window.clearInterval(this.timer);
    this.hideTip();
    this.el.remove();
  }
}

// Drag (ganzes Fenster) und Klick (quittieren) für alle Pets dieses Fensters.
window.addEventListener("mousemove", (ev) => {
  // Nach einem nativen Drag kommt kein mouseup an: Zustand zurücksetzen, sobald die Taste nicht mehr gedrückt ist.
  if (down && !(ev.buttons & 1)) {
    down = null;
    dragging = false;
  }
  if (!down || dragging || !(ev.buttons & 1)) return;
  if (Math.hypot(ev.screenX - down.x, ev.screenY - down.y) > 8) {
    dragging = true;
    win.startDragging();
  }
});
window.addEventListener("mouseup", () => {
  if (down && !dragging) down.view.ack();
  down = null;
});

// ------------------------------------------------------------------ Durchklicken im transparenten Bereich
// Das Fenster ist größer als die Sprites (Platz für Sprechblase/Tooltip). Klicks in den leeren Bereichen sollen
// an das Fenster darunter gehen: Mausposition abfragen und Mausereignisse nur über einem Sprite annehmen.
let ignoring = false;
let hitBusy = false;
async function updateClickThrough() {
  if (hitBusy || down) return; // beim Klicken/Ziehen nichts umschalten
  hitBusy = true;
  try {
    const [cur, pos, sf] = await Promise.all([cursorPosition(), win.outerPosition(), win.scaleFactor()]);
    const x = (cur.x - pos.x) / sf;
    const y = (cur.y - pos.y) / sf;
    let over = false;
    for (const el of document.querySelectorAll(".sprite")) {
      const r = el.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        over = true;
        break;
      }
    }
    if (ignoring === over) {
      ignoring = !over;
      await win.setIgnoreCursorEvents(ignoring);
    }
  } catch {
    /* ignore */
  } finally {
    hitBusy = false;
  }
}
win.setIgnoreCursorEvents(true).then(() => (ignoring = true)).catch(() => {});
window.setInterval(updateClickThrough, 50);

// ------------------------------------------------------------------ Fenstergröße
/** Setzt die Fenstergröße; bei `anchor` bleibt die Unterkante des Pets an ihrer Stelle (Größenwechsel). */
async function resizeSelf(slots: number, anchor: boolean) {
  const scale = getScale();
  const wl = Math.max(1, slots) * slotWidth(scale);
  const hl = windowHeight(scale);
  const sf = await win.scaleFactor();
  const inner = await win.innerSize();
  const nw = Math.round(wl * sf);
  const nh = Math.round(hl * sf);
  if (inner.width === nw && inner.height === nh) return;
  const pos = await win.outerPosition();
  await win.setSize(new LogicalSize(wl, hl));
  if (anchor && inner.height !== nh) await win.setPosition(new PhysicalPosition(pos.x, pos.y - (nh - inner.height)));
}

// ------------------------------------------------------------------ Bildschirmgrenzen
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Movable {
  outerPosition(): Promise<PhysicalPosition>;
  outerSize(): Promise<{ width: number; height: number }>;
  setPosition(p: PhysicalPosition): Promise<void>;
}

async function rectOf(w: Movable): Promise<Rect> {
  const p = await w.outerPosition();
  const s = await w.outerSize();
  return { x: p.x, y: p.y, w: s.width, h: s.height };
}

/** Arbeitsbereich (ohne Taskleiste) des Monitors, auf dem das Rechteck am meisten liegt, sonst des nächsten. */
async function workAreaFor(r: Rect): Promise<Rect | null> {
  const mons = await availableMonitors();
  let best: Rect | null = null;
  let bestScore = -Infinity;
  for (const m of mons) {
    const a: Rect = { x: m.workArea.position.x, y: m.workArea.position.y, w: m.workArea.size.width, h: m.workArea.size.height };
    const ox = Math.max(0, Math.min(r.x + r.w, a.x + a.w) - Math.max(r.x, a.x));
    const oy = Math.max(0, Math.min(r.y + r.h, a.y + a.h) - Math.max(r.y, a.y));
    // Überlappung zählt zuerst, bei keiner Überlappung gewinnt der Monitor mit dem kleinsten Abstand.
    const dist = Math.hypot(r.x + r.w / 2 - (a.x + a.w / 2), r.y + r.h / 2 - (a.y + a.h / 2));
    const score = ox * oy > 0 ? ox * oy : -dist;
    if (score > bestScore) {
      bestScore = score;
      best = a;
    }
  }
  return best;
}

/** Schiebt ein Fenster zurück in den sichtbaren Bereich, falls es herausgeschoben wurde. */
async function clampWindow(w: Movable) {
  try {
    const r = await rectOf(w);
    const a = await workAreaFor(r);
    if (!a) return;
    const x = Math.max(a.x, Math.min(r.x, a.x + a.w - r.w));
    const y = Math.max(a.y, Math.min(r.y, a.y + a.h - r.h));
    if (x !== r.x || y !== r.y) await w.setPosition(new PhysicalPosition(x, y));
  } catch {
    /* ignore */
  }
}

let moveTimer: number | undefined;
win.onMoved(() => {
  window.clearTimeout(moveTimer);
  moveTimer = window.setTimeout(async () => {
    await clampWindow(win);
    if (isController) {
      invoke("save_pet_position").catch(() => {});
    } else {
      const p = await win.outerPosition();
      try {
        localStorage.setItem(`codypets.pos.${slotIdx}`, `${p.x},${p.y}`);
      } catch {
        /* ignore */
      }
    }
  }, 400);
});

// ------------------------------------------------------------------ Viewer (Zusatzfenster im Modus "single")
if (!isController) {
  const view = new SlotView((sid) => emit("slot-ack", { sid }));
  rowEl.append(view.el);
  listen<{ slot: number; data: SlotData }>("slot-update", async (ev) => {
    if (ev.payload.slot !== slotIdx) return;
    await view.update(ev.payload.data);
    await resizeSelf(1, false);
    await clampWindow(win);
  });
  listen("scale-changed", async () => {
    await resizeSelf(1, true);
    await clampWindow(win);
    if (view.data) await view.update(view.data);
  });
  emit("slot-ready", { slot: slotIdx });
}

// ------------------------------------------------------------------ Controller
interface Session {
  state: PetState;
  cwd: string;
  message: string;
  title: string;
  ts: number;
  slot: number;
  petId: string;
}

const sessions = new Map<string, Session>();
const views: SlotView[] = [];
const slotWins = new Map<number, WebviewWindow>();
const lastData = new Map<number, SlotData>();
let prevCount = 0;
let sizeAnchor = false;

const LABEL: Record<PetState, string> = {
  idle: "",
  working: "arbeitet…",
  waiting: "wartet auf dich",
  done: "fertig!",
  error: "Fehler",
};

function project(cwd: string): string {
  const parts = cwd.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? "";
}

function allocSlot(): number {
  const used = new Set([...sessions.values()].map((s) => s.slot));
  for (let i = 0; i < MAX_SLOTS; i++) if (!used.has(i)) return i;
  return -1;
}

/** Lieblings-Pet für die erste Session, danach reihum andere Pets (solange noch welche frei sind). */
async function assignPets() {
  const index = await loadIndex();
  const fav = getSelectedPet();
  const ids = index.map((p) => p.id);
  const order = ids.includes(fav) ? [fav, ...ids.filter((i) => i !== fav)] : ids;
  const used = new Set<string>();
  const list = [...sessions.values()].sort((a, b) => a.slot - b.slot);
  for (const s of list) {
    if (s.petId && order.includes(s.petId) && !used.has(s.petId)) used.add(s.petId);
    else s.petId = "";
  }
  let n = 0;
  for (const s of list) {
    if (s.petId) continue;
    const free = order.find((id) => !used.has(id));
    s.petId = free ?? order[n++ % order.length] ?? "cody";
    used.add(s.petId);
  }
}

function bubbleText(s: Session): string {
  if (s.state === "idle") return "";
  const extra = s.state === "waiting" && s.message ? ` – ${s.message}` : "";
  const t = `${LABEL[s.state]}${extra}`;
  return t.length > 48 ? t.slice(0, 45) + "…" : t;
}

/** Anzeigename: automatischer Session-Titel, bis es ihn gibt der Projektordner; doppelte Namen werden nummeriert. */
function displayNames(list: [string, Session][]): string[] {
  const seen = new Map<string, number>();
  return list.map(([, s]) => {
    const full = s.title || project(s.cwd) || "Session";
    const base = full.length > MAX_NAME ? full.slice(0, MAX_NAME - 1).trimEnd() + "…" : full;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n > 1 ? `${base} (${n})` : base;
  });
}

function renderRow(items: SlotData[]) {
  while (views.length < items.length) views.push(new SlotView(ackSession));
  while (views.length > items.length) views.pop()!.destroy();
  items.forEach((d, i) => {
    rowEl.append(views[i].el); // sortiert die DOM-Reihenfolge
    views[i].update(d);
  });
}

function ackSession(sid: string) {
  const s = sessions.get(sid);
  if (!s) return;
  if (s.state === "done" || s.state === "error" || s.state === "waiting") {
    s.state = "idle";
    layout();
  }
}

async function showMain() {
  if (!(await win.isVisible())) await win.show();
}

async function createSlotWindow(slot: number) {
  const scale = getScale();
  const sf = await win.scaleFactor();
  const pos = await win.outerPosition();
  let x = (pos.x + slot * (slotWidth(scale) + 8) * sf) / sf;
  let y = pos.y / sf;
  try {
    const saved = localStorage.getItem(`codypets.pos.${slot}`);
    if (saved) {
      const [sx, sy] = saved.split(",").map(Number);
      if (Number.isFinite(sx) && Number.isFinite(sy)) {
        x = sx / sf;
        y = sy / sf;
      }
    }
  } catch {
    /* ignore */
  }
  const w = new WebviewWindow(`pet-${slot}`, {
    url: `index.html?slot=${slot}`,
    title: "CodyPets",
    x,
    y,
    width: slotWidth(scale),
    height: windowHeight(scale),
    transparent: true,
    decorations: false,
    shadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    focus: false,
  });
  slotWins.set(slot, w);
}

async function doLayout() {
  await assignPets();
  const mode = getLayout();
  const list = [...sessions.entries()].sort((a, b) => a[1].slot - b[1].slot);
  const names = displayNames(list);
  const datas: (SlotData & { slot: number })[] = list.map(([sid, s], i) => ({
    sid,
    slot: s.slot,
    petId: s.petId,
    state: s.state,
    bubble: bubbleText(s),
    name: names[i],
  }));

  // Hauptfenster: im Modus "row" alle Pets, im Modus "single" nur das Pet auf Slot 0.
  const placeholder: SlotData = { sid: "", petId: getSelectedPet(), state: "idle", bubble: "", name: "" };
  let mainItems: SlotData[];
  if (datas.length === 0) mainItems = [placeholder];
  else if (mode === "row") mainItems = datas;
  else mainItems = datas.filter((d) => d.slot === 0);
  renderRow(mainItems);
  await resizeSelf(mainItems.length, sizeAnchor);
  sizeAnchor = true;
  if (await win.isVisible()) await clampWindow(win); // Reihe wächst nach rechts: nicht aus dem Bild laufen

  // Zusatzfenster im Modus "single".
  let createdAny = false;
  const wanted = new Map<number, SlotData>();
  if (mode === "single") for (const d of datas) if (d.slot > 0) wanted.set(d.slot, d);
  for (const [slot, w] of [...slotWins]) {
    if (!wanted.has(slot)) {
      slotWins.delete(slot);
      lastData.delete(slot);
      w.destroy().catch(() => {});
    }
  }
  for (const [slot, d] of wanted) {
    if (!slotWins.has(slot)) {
      await createSlotWindow(slot);
      createdAny = true;
    }
    lastData.set(slot, d);
    emit("slot-update", { slot, data: d });
  }

  // Sichtbarkeit des Hauptfensters.
  if (datas.length > 0) {
    if (mainItems.length > 0) await showMain();
    else await win.hide();
  } else if (!getAutoHide()) {
    await showMain();
  } else if (prevCount > 0) {
    await win.hide();
  }
  prevCount = datas.length;
  // Neue Einzelfenster können über den Rand oder übereinander landen: kurz warten, dann ordnen.
  if (createdAny) window.setTimeout(() => fixOverlaps().catch(() => {}), 800);
}

let chain: Promise<void> = Promise.resolve();
function layout() {
  chain = chain.then(doLayout).catch((e) => console.error("layout", e));
}

/**
 * Ordnet die Pet-Fenster im Modus "single" neu, wenn sie sich überlappen (z. B. nach einer Größenänderung
 * oder bei neuen Fenstern): nebeneinander, am Monitorrand in die nächste Zeile umbrechend und im sichtbaren Bereich.
 */
async function fixOverlaps() {
  if (getLayout() !== "single") return;
  const items: Movable[] = [];
  if ([...sessions.values()].some((s) => s.slot === 0)) items.push(win);
  for (const [, w] of [...slotWins].sort((a, b) => a[0] - b[0])) items.push(w);
  if (items.length < 2) return;
  const rects = await Promise.all(items.map(rectOf));
  const area = await workAreaFor(rects[0]);
  let bad = false;
  for (let i = 0; i < rects.length && !bad; i++) {
    const a = rects[i];
    if (area && (a.x < area.x || a.y < area.y || a.x + a.w > area.x + area.w || a.y + a.h > area.y + area.h)) bad = true;
    for (let j = i + 1; j < rects.length; j++) {
      const b = rects[j];
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) bad = true;
    }
  }
  if (!bad) return;

  const gap = Math.round(8 * (await win.scaleFactor()));
  const left = area?.x ?? rects[0].x;
  const right = area ? area.x + area.w : Infinity;
  const total = rects.reduce((sum, r) => sum + r.w, 0) + gap * (rects.length - 1);
  let x = Math.max(left, Math.min(rects[0].x, right - total));
  const baseY = rects[0].y + rects[0].h; // Unterkante des ersten Fensters bleibt, weitere Zeilen wachsen nach oben
  const rowH = Math.max(...rects.map((r) => r.h)) + gap;
  let row = 0;
  for (let i = 0; i < items.length; i++) {
    if (x + rects[i].w > right && x > left) {
      row++;
      x = left;
    }
    let y = baseY - rects[i].h - row * rowH;
    if (area) y = Math.max(area.y, Math.min(y, area.y + area.h - rects[i].h));
    await items[i].setPosition(new PhysicalPosition(x, y));
    x += rects[i].w + gap;
  }
}

function onClaudeEvent(e: ClaudeEvent) {
  const id = e.session_id ?? "default";
  const name = e.hook_event_name;
  const prev = sessions.get(id);

  if (name === "SessionEnd") {
    if (prev) {
      sessions.delete(id);
      layout();
    }
    return;
  }

  const title = (typeof e.session_title === "string" && e.session_title) || prev?.title || "";
  const cwd = e.cwd ?? prev?.cwd ?? "";
  let state: PetState | null = null;
  let message = "";

  switch (name) {
    case "SessionStart":
      state = "idle";
      break;
    case "UserPromptSubmit":
      state = "working";
      break;
    case "PermissionRequest":
      state = "waiting";
      message = typeof e.tool_name === "string" ? `${e.tool_name} erlauben?` : "";
      break;
    case "PreToolUse":
    case "PostToolUse":
    case "PostToolUseFailure":
    case "PermissionDenied":
      // Jedes Tool-Ereignis nach einer Abfrage heißt: Claude arbeitet weiter (auch nach "Ablehnen").
      if (prev?.state === "error") return;
      state = "working";
      break;
    case "Notification":
      // Permission-Abfragen meldet schon PermissionRequest (sofort); Notification kommt 3-4 s später.
      if (prev?.state === "waiting") return;
      // "idle_prompt": Claude wartet nur im Leerlauf auf die nächste Eingabe - kein Handlungsbedarf.
      if (e.notification_type === "idle_prompt") return;
      state = "waiting";
      message = typeof e.message === "string" ? e.message : "";
      break;
    case "Stop":
      state = "done";
      break;
    case "StopFailure":
      state = "error";
      break;
  }

  if (!state) {
    if (prev) {
      prev.ts = Date.now();
      if (title !== prev.title) {
        prev.title = title;
        layout();
      }
    }
    return;
  }

  const slot = prev?.slot ?? allocSlot();
  if (slot < 0) return;
  sessions.set(id, { state, cwd, message, title, ts: Date.now(), slot, petId: prev?.petId ?? "" });
  layout();
}

/** Aufräumen: "fertig" nach 20 s auf idle; Sessions ohne Lebenszeichen (Terminal hart geschlossen) entfernen. */
const DONE_TTL = 20_000;
const BUSY_TTL = 10 * 60_000;
const SESSION_TTL = 30 * 60_000;
if (isController) {
  window.setInterval(() => {
    const now = Date.now();
    let changed = false;
    for (const [id, s] of sessions) {
      const age = now - s.ts;
      if (age > SESSION_TTL) {
        sessions.delete(id);
        changed = true;
      } else if (s.state === "done" && age > DONE_TTL) {
        s.state = "idle";
        changed = true;
      } else if (age > BUSY_TTL && (s.state === "working" || s.state === "waiting")) {
        s.state = "idle";
        changed = true;
      }
    }
    if (changed) layout();
  }, 1000);

  listen<ClaudeEvent>(EVENTS.claude, (ev) => onClaudeEvent(ev.payload));
  listen<{ sid: string }>("slot-ack", (ev) => ackSession(ev.payload.sid));
  listen<{ slot: number }>("slot-ready", (ev) => {
    const d = lastData.get(ev.payload.slot);
    if (d) emit("slot-update", { slot: ev.payload.slot, data: d });
  });
  listen<string>(EVENTS.petChanged, () => {
    for (const s of sessions.values()) s.petId = "";
    layout();
  });
  listen("layout-changed", () => layout()); // auch nach Änderung der Sprechblasen-Einstellung
  listen("scale-changed", () => {
    layout();
    window.setTimeout(() => fixOverlaps().catch(() => {}), 500);
  });

  layout();
}
