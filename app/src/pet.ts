import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  EVENTS,
  getAutoHide,
  getScale,
  getSelectedPet,
  loadPet,
  type ClaudeEvent,
  type PetManifest,
  type PetState,
} from "./shared";

const spriteEl = document.getElementById("sprite") as HTMLDivElement;
const bubbleEl = document.getElementById("bubble") as HTMLDivElement;

// ------------------------------------------------------------------ Sprite-Animation
let manifest: PetManifest | null = null;
let current: PetState = "idle";
let frame = 0;
let timer: number | undefined;

function applySprite() {
  if (!manifest) return;
  const scale = getScale();
  const [fw, fh] = manifest.frame;
  const st = manifest.states[current] ?? manifest.states.idle;
  const cols = Math.max(...Object.values(manifest.states).map((s) => s.frames));
  const rows = Object.keys(manifest.states).length;
  spriteEl.style.width = `${fw * scale}px`;
  spriteEl.style.height = `${fh * scale}px`;
  spriteEl.style.backgroundSize = `${fw * cols * scale}px ${fh * rows * scale}px`;
  spriteEl.style.backgroundPosition = `${-frame * fw * scale}px ${-st.row * fh * scale}px`;
}

function restartAnimation() {
  if (timer) window.clearInterval(timer);
  if (!manifest) return;
  const st = manifest.states[current] ?? manifest.states.idle;
  frame = 0;
  applySprite();
  timer = window.setInterval(() => {
    frame = (frame + 1) % st.frames;
    applySprite();
  }, 1000 / st.fps);
}

async function selectPet(id: string) {
  try {
    manifest = await loadPet(id);
  } catch {
    manifest = await loadPet("cody");
  }
  spriteEl.style.backgroundImage = `url(/${manifest.id}/${manifest.sheet})`;
  restartAnimation();
}

// ------------------------------------------------------------------ Session-Zustände
interface Session {
  state: PetState;
  cwd: string;
  message: string;
  ts: number;
}
const sessions = new Map<string, Session>();
let doneTimeout: number | undefined;

const PRIORITY: PetState[] = ["waiting", "error", "working", "done", "idle"];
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

function render() {
  let best: PetState = "idle";
  let bestSession: Session | undefined;
  for (const p of PRIORITY) {
    const hit = [...sessions.values()].filter((s) => s.state === p).sort((a, b) => b.ts - a.ts)[0];
    if (hit) {
      best = p;
      bestSession = hit;
      break;
    }
  }

  if (best !== current) {
    current = best;
    restartAnimation();
  }

  if (best === "idle" || !bestSession) {
    bubbleEl.classList.remove("show");
  } else {
    const name = project(bestSession.cwd);
    const extra = best === "waiting" && bestSession.message ? ` – ${bestSession.message}` : "";
    const text = `${name ? name + ": " : ""}${LABEL[best]}${extra}`;
    bubbleEl.textContent = text.length > 70 ? text.slice(0, 67) + "…" : text;
    bubbleEl.classList.add("show");
  }

  // "fertig" verschwindet nach einer Weile von selbst.
  window.clearTimeout(doneTimeout);
  if (best === "done") {
    doneTimeout = window.setTimeout(() => {
      for (const s of sessions.values()) if (s.state === "done") s.state = "idle";
      render();
    }, 20_000);
  }
}

/** Pet nur zeigen, solange eine Session offen ist (wenn eingestellt). */
let hadSessions = false;
function updateVisibility() {
  const win = getCurrentWindow();
  if (sessions.size > 0) {
    hadSessions = true;
    win.show().catch(() => {});
  } else if (hadSessions && getAutoHide()) {
    hadSessions = false;
    win.hide().catch(() => {});
  }
}

/** Sessions ohne Lebenszeichen (z. B. Terminal hart geschlossen) aufräumen. */
const SESSION_TTL = 30 * 60_000;
const BUSY_TTL = 10 * 60_000;
window.setInterval(() => {
  const now = Date.now();
  let changed = false;
  for (const [id, s] of sessions) {
    const age = now - s.ts;
    if (age > SESSION_TTL) {
      sessions.delete(id);
      changed = true;
    } else if (age > BUSY_TTL && (s.state === "working" || s.state === "waiting")) {
      s.state = "idle";
      changed = true;
    }
  }
  if (changed) {
    render();
    updateVisibility();
  }
}, 30_000);

function onClaudeEvent(e: ClaudeEvent) {
  const id = e.session_id ?? "default";
  const cwd = e.cwd ?? sessions.get(id)?.cwd ?? "";
  const prev = sessions.get(id);
  const base = { cwd, message: "", ts: Date.now() };

  if (e.hook_event_name !== "SessionEnd") hadSessions = true;
  switch (e.hook_event_name) {
    case "SessionStart":
      sessions.set(id, { ...base, state: "idle" });
      break;
    case "UserPromptSubmit":
      sessions.set(id, { ...base, state: "working" });
      break;
    case "PermissionRequest":
      sessions.set(id, { ...base, state: "waiting", message: typeof e.tool_name === "string" ? `${e.tool_name} erlauben?` : "" });
      break;
    case "PreToolUse":
    case "PostToolUse":
    case "PostToolUseFailure":
    case "PermissionDenied":
      // Jedes Tool-Ereignis nach einer Abfrage heißt: Claude arbeitet weiter (auch nach "Ablehnen").
      // Die Reihenfolge PreToolUse -> PermissionRequest bleibt korrekt: "waiting" kommt danach.
      if (prev?.state === "error") return;
      sessions.set(id, { ...base, state: "working" });
      break;
    case "Notification":
      // Permission-Abfragen meldet schon PermissionRequest (sofort); Notification kommt 3-4 s später.
      if (prev?.state === "waiting") return;
      // "idle_prompt": Claude wartet nur im Leerlauf auf die nächste Eingabe (nach ~60 s) - kein Handlungsbedarf.
      if (e.notification_type === "idle_prompt") return;
      sessions.set(id, { ...base, state: "waiting", message: typeof e.message === "string" ? e.message : "" });
      break;
    case "Stop":
      sessions.set(id, { ...base, state: "done" });
      break;
    case "StopFailure":
      sessions.set(id, { ...base, state: "error" });
      break;
    case "SessionEnd":
      sessions.delete(id);
      break;
    default:
      if (prev) prev.ts = Date.now();
      return;
  }
  render();
  updateVisibility();
}

/** Klick auf das Pet = "gesehen": done/error/waiting werden quittiert. */
function acknowledge() {
  for (const s of sessions.values()) {
    if (s.state === "done" || s.state === "error" || s.state === "waiting") s.state = "idle";
  }
  render();
}

// ------------------------------------------------------------------ Drag & Klick
let down: { x: number; y: number } | null = null;
let dragging = false;

spriteEl.addEventListener("mousedown", (ev) => {
  if (ev.button !== 0) return;
  down = { x: ev.screenX, y: ev.screenY };
  dragging = false;
});
window.addEventListener("mousemove", (ev) => {
  if (!down || dragging || !(ev.buttons & 1)) return;
  if (Math.hypot(ev.screenX - down.x, ev.screenY - down.y) > 8) {
    dragging = true;
    getCurrentWindow().startDragging();
  }
});
window.addEventListener("mouseup", () => {
  if (down && !dragging) acknowledge();
  down = null;
});

// Position merken: nach dem Verschieben (entprellt) in Rust speichern.
let moveTimer: number | undefined;
getCurrentWindow().onMoved(() => {
  window.clearTimeout(moveTimer);
  moveTimer = window.setTimeout(() => invoke("save_pet_position").catch(() => {}), 400);
});

// ------------------------------------------------------------------ Start
listen<ClaudeEvent>(EVENTS.claude, (ev) => onClaudeEvent(ev.payload));
listen<string>(EVENTS.petChanged, (ev) => selectPet(ev.payload));
window.addEventListener("storage", () => applySprite());
listen("scale-changed", () => applySprite());

// Das Pet-Fenster startet unsichtbar (tauri.conf.json) und erscheint mit der ersten Session.
// Ist "automatisch ausblenden" aus, ist es von Anfang an sichtbar.
if (!getAutoHide()) getCurrentWindow().show().catch(() => {});

selectPet(getSelectedPet());
