import { emit, listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import {
  EVENTS,
  getAutoHide,
  getBubbles,
  getLayout,
  getScale,
  getSelectedPet,
  loadIndex,
  loadPet,
  setAutoHide,
  setBubbles,
  setLayout,
  setScale,
  setSelectedPet,
  type ClaudeEvent,
  type LayoutMode,
} from "./shared";

const petsEl = document.getElementById("pets") as HTMLDivElement;
const scaleEl = document.getElementById("scale") as HTMLInputElement;
const scaleVal = document.getElementById("scaleVal") as HTMLSpanElement;
const statusEl = document.getElementById("status") as HTMLParagraphElement;

// ------------------------------------------------------------------ Pet-Galerie
async function renderPets() {
  const index = await loadIndex();
  const selected = getSelectedPet();
  petsEl.innerHTML = "";
  for (const info of index) {
    const m = await loadPet(info.id);
    const [fw, fh] = m.frame;
    const cols = Math.max(...Object.values(m.states).map((s) => s.frames));
    const rows = Object.keys(m.states).length;
    const s = 4;

    const btn = document.createElement("button");
    btn.className = "pet" + (info.id === selected ? " active" : "");
    btn.title = info.description ?? "";

    const prev = document.createElement("div");
    prev.className = "preview";
    prev.style.width = `${fw * s}px`;
    prev.style.height = `${fh * s}px`;
    prev.style.backgroundImage = `url(/${m.id}/${m.sheet})`;
    prev.style.backgroundSize = `${fw * cols * s}px ${fh * rows * s}px`;
    prev.style.backgroundPosition = `0 ${-m.states.idle.row * fh * s}px`;

    const name = document.createElement("div");
    name.className = "name";
    name.textContent = info.name;

    btn.append(prev, name);
    btn.addEventListener("click", async () => {
      setSelectedPet(info.id);
      await emit(EVENTS.petChanged, info.id);
      renderPets();
    });
    petsEl.append(btn);
  }
}

// ------------------------------------------------------------------ Größe
scaleEl.value = String(getScale());
scaleVal.textContent = `${scaleEl.value}×`;
scaleEl.addEventListener("input", async () => {
  setScale(Number(scaleEl.value));
  scaleVal.textContent = `${scaleEl.value}×`;
  await emit("scale-changed");
});

const autoHideEl = document.getElementById("autohide") as HTMLInputElement;
autoHideEl.checked = getAutoHide();
autoHideEl.addEventListener("change", () => setAutoHide(autoHideEl.checked));

const bubblesEl = document.getElementById("bubbles") as HTMLInputElement;
bubblesEl.checked = getBubbles();
bubblesEl.addEventListener("change", async () => {
  setBubbles(bubblesEl.checked);
  await emit("layout-changed");
});

const autostartEl = document.getElementById("autostart") as HTMLInputElement;
invoke<boolean>("autostart_enabled").then((on) => (autostartEl.checked = on)).catch(() => {});
autostartEl.addEventListener("change", async () => {
  try {
    await invoke("set_autostart", { enabled: autostartEl.checked });
  } catch {
    autostartEl.checked = !autostartEl.checked; // Umschalten fehlgeschlagen: Anzeige zurücksetzen
  }
});

const layoutEl = document.getElementById("layout") as HTMLSelectElement;
layoutEl.value = getLayout();
layoutEl.addEventListener("change", async () => {
  setLayout(layoutEl.value as LayoutMode);
  await emit("layout-changed");
});

// ------------------------------------------------------------------ Test-Buttons
let testCount = 0;
const testIds: string[] = [];
document.getElementById("addSession")!.addEventListener("click", () => {
  const n = ++testCount;
  const id = `settings-test-${n}`;
  testIds.push(id);
  const base = { session_id: id, cwd: `C:\\demo\\projekt-${n}`, session_title: n % 2 ? `Test-Session ${n}` : undefined };
  emit(EVENTS.claude, { ...base, hook_event_name: "SessionStart" });
  emit(EVENTS.claude, { ...base, hook_event_name: "UserPromptSubmit" });
});
document.getElementById("endSessions")!.addEventListener("click", () => {
  for (const id of [...testIds, "settings-test"]) emit(EVENTS.claude, { hook_event_name: "SessionEnd", session_id: id });
  testIds.length = 0;
});
document.querySelectorAll<HTMLButtonElement>("button[data-test]").forEach((b) => {
  b.addEventListener("click", () => {
    const payload: ClaudeEvent = {
      hook_event_name: b.dataset.test,
      session_id: "settings-test",
      cwd: "C:\\demo\\mein-projekt",
      message: b.dataset.test === "Notification" ? "Claude braucht deine Erlaubnis" : undefined,
    };
    emit(EVENTS.claude, payload);
  });
});

// ------------------------------------------------------------------ Verbindungsstatus
let lastEvent: { name: string; at: number } | null = null;

listen<ClaudeEvent>(EVENTS.claude, (ev) => {
  if (ev.payload.session_id?.startsWith("settings-test")) return;
  lastEvent = { name: ev.payload.hook_event_name ?? "?", at: Date.now() };
  updateStatus(true);
});

async function updateStatus(known?: boolean) {
  let up = known ?? false;
  if (!up) {
    try {
      const port = await invoke<number>("event_port");
      await fetch(`http://127.0.0.1:${port}/health`, { mode: "no-cors" });
      up = true;
    } catch {
      up = false;
    }
  }
  if (!up) {
    statusEl.textContent = "Event-Server läuft nicht (Port belegt?)";
    statusEl.className = "status bad";
    return;
  }
  const port = await invoke<number>("event_port");
  const last = lastEvent
    ? ` – letztes Event: ${lastEvent.name} (${Math.round((Date.now() - lastEvent.at) / 1000)} s her)`
    : " – noch kein Event von Claude Code empfangen";
  statusEl.textContent = `Lauscht auf 127.0.0.1:${port}${last}`;
  statusEl.className = "status ok";
}

setInterval(() => updateStatus(), 5000);
updateStatus();
renderPets();
