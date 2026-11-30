// Leitet Claude-Code-Hook-Events an die lokale CodyPets-App weiter.
// Darf Claude Code nie blockieren: kurzer Timeout, Fehler werden still geschluckt.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

const URL = `http://127.0.0.1:${process.env.CODYPETS_PORT || 47821}/event`;

async function readStdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString("utf8");
}

async function post(body) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 500);
  try {
    await fetch(URL, { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: ctl.signal });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

try {
  const raw = (await readStdin()).trim();
  if (raw) {
    let evt = {};
    try { evt = JSON.parse(raw); } catch {}
    const ok = await post(raw);
    // App nicht erreichbar: bei SessionStart optional starten (Pfad per CODYPETS_EXE).
    const exe = process.env.CODYPETS_EXE;
    if (!ok && evt.hook_event_name === "SessionStart" && exe && existsSync(exe)) {
      spawn(exe, [], { detached: true, stdio: "ignore", windowsHide: true }).unref();
    }
  }
} catch {}
process.exit(0);
