export type PetState = "idle" | "working" | "waiting" | "done" | "error";

export interface PetManifest {
  id: string;
  name: string;
  author?: string;
  description?: string;
  sheet: string;
  frame: [number, number];
  states: Record<string, { row: number; frames: number; fps: number }>;
}

export interface PetInfo {
  id: string;
  name: string;
  author?: string;
  description?: string;
}

/** Payload, den die Claude-Code-Hooks liefern (Felder laut Hook-Input von Claude Code). */
export interface ClaudeEvent {
  hook_event_name?: string;
  session_id?: string;
  cwd?: string;
  message?: string;
  session_title?: string;
  [key: string]: unknown;
}

const PET_KEY = "codypets.pet";
const SCALE_KEY = "codypets.scale";

export function getSelectedPet(): string {
  try {
    return localStorage.getItem(PET_KEY) || "cody";
  } catch {
    return "cody";
  }
}

export function setSelectedPet(id: string) {
  try {
    localStorage.setItem(PET_KEY, id);
  } catch {
    /* ignore */
  }
}

export function getScale(): number {
  try {
    const v = Number(localStorage.getItem(SCALE_KEY));
    return v >= 2 && v <= 10 ? v : 6;
  } catch {
    return 6;
  }
}

export function setScale(v: number) {
  try {
    localStorage.setItem(SCALE_KEY, String(v));
  } catch {
    /* ignore */
  }
}

const AUTOHIDE_KEY = "codypets.autohide";

/** Pet ausblenden, sobald keine Claude-Code-Session mehr offen ist (Standard: an). */
export function getAutoHide(): boolean {
  try {
    return localStorage.getItem(AUTOHIDE_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setAutoHide(v: boolean) {
  try {
    localStorage.setItem(AUTOHIDE_KEY, v ? "1" : "0");
  } catch {
    /* ignore */
  }
}

const BUBBLES_KEY = "codypets.bubbles";

/** Sprechblasen mit dem Zustand anzeigen (Standard: an). Der Name beim Hovern bleibt davon unberührt. */
export function getBubbles(): boolean {
  try {
    return localStorage.getItem(BUBBLES_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setBubbles(v: boolean) {
  try {
    localStorage.setItem(BUBBLES_KEY, v ? "1" : "0");
  } catch {
    /* ignore */
  }
}

export type LayoutMode = "row" | "single";
const LAYOUT_KEY = "codypets.layout";

/** "row": alle Pets in einem Fenster nebeneinander, "single": jedes Pet ein eigenes Fenster. */
export function getLayout(): LayoutMode {
  try {
    return localStorage.getItem(LAYOUT_KEY) === "single" ? "single" : "row";
  } catch {
    return "row";
  }
}

export function setLayout(v: LayoutMode) {
  try {
    localStorage.setItem(LAYOUT_KEY, v);
  } catch {
    /* ignore */
  }
}

/** Frame-Größe der Pets (alle Pets nutzen derzeit 18x18). */
export const FRAME = 18;
/** Breite eines Pet-Slots in logischen Pixeln (wächst mit der Pet-Größe, Platz für die Sprechblase). */
export const slotWidth = (scale: number) => Math.max(FRAME * scale + 24, 150);
/** Fensterhöhe: Sprite plus Platz für Sprechblase/Tooltip (bis 3 Zeilen). */
export const windowHeight = (scale: number) => FRAME * scale + 84;

export async function loadIndex(): Promise<PetInfo[]> {
  const res = await fetch("/index.json");
  return res.json();
}

export async function loadPet(id: string): Promise<PetManifest> {
  const res = await fetch(`/${id}/pet.json`);
  if (!res.ok) throw new Error(`Pet ${id} nicht gefunden`);
  return res.json();
}

export const EVENTS = {
  claude: "claude-event",
  petChanged: "pet-changed",
} as const;
