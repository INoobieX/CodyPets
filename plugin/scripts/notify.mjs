// Leitet Claude-Code-Hook-Events an die lokale CodyPets-App weiter.
// Darf Claude Code nie blockieren: kurzer Timeout, Fehler werden still geschluckt.
import { join } from "node:path";
import { spawn } from "node:child_process";
import { readFileSync, existsSync, openSync, readSync, fstatSync, closeSync } from "node:fs";

// Zugriffs-Token der App (liegt im Konfigurationsordner, siehe lib.rs).
function readToken() {
  try {
    const home = process.env.HOME || "";
    const dir =
      process.platform === "win32"
        ? join(process.env.APPDATA || "", "CodyPets")
        : process.platform === "darwin"
          ? join(home, "Library", "Application Support", "CodyPets")
          : join(process.env.XDG_CONFIG_HOME || join(home, ".config"), "CodyPets");
    return readFileSync(join(dir, "token"), "utf8").trim();
  } catch {
    return "";
  }
}

const URL = `http://127.0.0.1:${process.env.CODYPETS_PORT || 47821}/event`;

async function readStdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString("utf8");
}

// Liest den automatischen Session-Titel ("ai-title") aus dem Ende des Transkripts.
function readTitle(path) {
  try {
    const fd = openSync(path, "r");
    try {
      const size = fstatSync(fd).size;
      const len = Math.min(size, 512 * 1024);
      const buf = Buffer.alloc(len);
      readSync(fd, buf, 0, len, size - len);
      const re = /"aiTitle":"((?:[^"\\]|\\.)*)"/g;
      const text = buf.toString("utf8");
      let m, last;
      while ((m = re.exec(text))) last = m[1];
      return last ? JSON.parse(`"${last}"`) : undefined;
    } finally {
      closeSync(fd);
    }
  } catch {
    return undefined;
  }
}

async function post(body) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 500);
  try {
    await fetch(URL, { method: "POST", headers: { "Content-Type": "application/json", "X-CodyPets-Token": readToken() }, body, signal: ctl.signal });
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
    let body = raw;
    if (typeof evt.transcript_path === "string") {
      const title = readTitle(evt.transcript_path);
      if (title) body = JSON.stringify({ ...evt, session_title: title });
    }
    const ok = await post(body);
    // App nicht erreichbar: bei SessionStart optional starten (Pfad per CODYPETS_EXE).
    const exe = process.env.CODYPETS_EXE;
    if (!ok && evt.hook_event_name === "SessionStart" && exe && existsSync(exe)) {
      spawn(exe, [], { detached: true, stdio: "ignore", windowsHide: true }).unref();
    }
  }
} catch {}
process.exit(0);
