// Generiert die Pixel-Art-Sprite-Sheets der Pets (ohne externe Abhängigkeiten).
// Aufruf: node tools/gen-pets.mjs   (aus dem Repo-Root)
import { deflateSync, crc32 } from "node:zlib";
import { mkdirSync, writeFileSync, readdirSync, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PETS_DIR = join(ROOT, "pets");

const FW = 18; // Frame-Breite
const FH = 18; // Frame-Höhe
const FRAMES = 4;

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255];

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

class Sheet {
  constructor(states) {
    this.w = FW * FRAMES;
    this.h = FH * states;
    this.buf = Buffer.alloc(this.w * this.h * 4);
  }
  px(frameX, row, x, y, color) {
    if (x < 0 || y < 0 || x >= FW || y >= FH) return;
    const X = frameX * FW + x;
    const Y = row * FH + y;
    const i = (Y * this.w + X) * 4;
    this.buf[i] = color[0];
    this.buf[i + 1] = color[1];
    this.buf[i + 2] = color[2];
    this.buf[i + 3] = color[3];
  }
  png() {
    return encodePng(this.w, this.h, this.buf);
  }
}

// ---------------------------------------------------------------- Cody (Roboter)
const C = {
  outline: hex("#2b2d42"),
  body: hex("#cfd8e3"),
  shade: hex("#8d99ae"),
  screen: hex("#14213d"),
  eye: hex("#5ce1e6"),
  green: hex("#4ade80"),
  yellow: hex("#facc15"),
  orange: hex("#fb923c"),
  red: hex("#f87171"),
  white: hex("#ffffff"),
};

/** Zeichnet Cody in ein Frame. opts: dx, dy, light, eyes, armL, armR, extra */
function drawCody(sheet, f, row, o) {
  const ox = 1 + (o.dx ?? 0);
  const oy = 3 + (o.dy ?? 0);
  const p = (x, y, c) => sheet.px(f, row, ox + x, oy + y, c);
  const rect = (x, y, w, h, c) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) p(x + i, y + j, c);
  };

  // Antenne + Licht
  rect(7, 2, 2, 1, C.outline);
  rect(7, 0, 2, 2, o.light ?? C.shade);

  // Kopf
  rect(3, 3, 10, 7, C.outline);
  rect(4, 4, 8, 5, C.body);
  rect(4, 8, 8, 1, C.shade);
  // Display
  rect(5, 5, 6, 3, C.screen);

  // Augen
  const eyes = o.eyes ?? "open";
  const ex = o.eyeShift ?? 0;
  if (eyes === "open") {
    rect(6 + ex, 5, 1, 2, C.eye);
    rect(9 + ex, 5, 1, 2, C.eye);
  } else if (eyes === "blink") {
    rect(6 + ex, 6, 1, 1, C.eye);
    rect(9 + ex, 6, 1, 1, C.eye);
  } else if (eyes === "happy") {
    // ^ ^
    p(6, 6, C.eye); p(7, 5, C.eye); p(8, 6, C.eye); // links
    p(9, 6, C.eye); p(10, 5, C.eye);
    p(7, 6, C.screen);
  } else if (eyes === "x") {
    p(6, 5, C.red); p(7, 6, C.red); p(7, 5, C.red); p(6, 6, C.red);
    p(9, 5, C.red); p(10, 6, C.red); p(10, 5, C.red); p(9, 6, C.red);
  } else if (eyes === "wide") {
    rect(6, 5, 2, 2, C.eye);
    rect(9, 5, 2, 2, C.eye);
    p(6, 5, C.white); p(9, 5, C.white);
  }

  // Torso
  rect(4, 10, 8, 4, C.outline);
  rect(5, 11, 6, 2, C.body);
  rect(7, 11, 2, 1, o.light ?? C.shade);

  // Arme
  const armL = o.armL ?? 0; // 0 = unten, 1 = oben, 2 = mittig
  const armR = o.armR ?? 0;
  const arm = (x, mode) => {
    if (mode === 1) {
      rect(x, 7, 1, 4, C.outline);
      rect(x, 7, 1, 1, C.shade);
    } else if (mode === 2) {
      rect(x, 9, 1, 3, C.outline);
    } else {
      rect(x, 10, 1, 3, C.outline);
    }
  };
  arm(2, armL);
  arm(13, armR);

  // Füße
  rect(5, 14, 2, 1, C.outline);
  rect(9, 14, 2, 1, C.outline);
  if (o.feetUp) {
    rect(5, 14, 2, 1, [0, 0, 0, 0]);
    rect(9, 14, 2, 1, [0, 0, 0, 0]);
  }

  // Extras (außerhalb des Körpers, Pixelkoordinaten im Frame)
  for (const e of o.extra ?? []) sheet.px(f, row, e.x, e.y, e.c);
}

const bang = (c) => [
  { x: 15, y: 1, c }, { x: 15, y: 2, c }, { x: 15, y: 3, c }, { x: 15, y: 5, c },
];
const dots = (n, c) => Array.from({ length: n }, (_, i) => ({ x: 13 + i * 2 > 17 ? 17 : 13 + i * 2, y: 1, c }));
const spark = (x, y, c) => [
  { x, y, c }, { x: x - 1, y, c }, { x: x + 1, y, c }, { x, y: y - 1, c }, { x, y: y + 1, c },
];

const cody = {
  id: "cody",
  name: "Cody",
  author: "CodyPets",
  description: "Der kleine Coding-Roboter.",
  states: ["idle", "working", "waiting", "done", "error"],
  draw(sheet, state, row, f) {
    switch (state) {
      case "idle":
        drawCody(sheet, f, row, {
          dy: f === 1 || f === 2 ? 1 : 0,
          eyes: f === 3 ? "blink" : "open",
          light: C.green,
        });
        break;
      case "working":
        drawCody(sheet, f, row, {
          eyes: "open",
          eyeShift: f % 2 === 0 ? -1 : 0,
          light: f % 2 === 0 ? C.yellow : C.orange,
          armL: f % 2 === 0 ? 2 : 0,
          armR: f % 2 === 0 ? 0 : 2,
          extra: dots(f === 0 ? 1 : f === 1 ? 2 : 3, C.shade),
        });
        break;
      case "waiting":
        drawCody(sheet, f, row, {
          eyes: "wide",
          light: f % 2 === 0 ? C.orange : C.yellow,
          armR: f % 2 === 0 ? 1 : 2,
          dy: f === 1 || f === 3 ? -1 : 0,
          extra: f < 3 ? bang(C.orange) : [],
        });
        break;
      case "done": {
        const dys = [0, -1, -2, -1];
        drawCody(sheet, f, row, {
          dy: dys[f],
          eyes: "happy",
          light: C.green,
          armL: 1,
          armR: 1,
          feetUp: f === 2,
          extra: [...spark(1 + f * 4, 2 + (f % 2) * 2, C.yellow), ...spark(15 - f * 3, 6, C.white)],
        });
        break;
      }
      case "error":
        drawCody(sheet, f, row, {
          dx: f % 2 === 0 ? -1 : 1,
          eyes: "x",
          light: C.red,
        });
        break;
    }
  },
};

// ---------------------------------------------------------------- Varianten (Farbtausch von Cody)
function variant(id, name, description, swaps) {
  return {
    id,
    name,
    author: "CodyPets",
    description,
    states: cody.states,
    draw: cody.draw,
    recolor: swaps.map(([from, to]) => [hex(from), hex(to)]),
  };
}
const pets = [
  cody,
  variant("pinky", "Pinky", "Cody in Rosa.", [["#cfd8e3", "#f9a8d4"], ["#8d99ae", "#c0558f"]]),
  variant("minty", "Minty", "Cody in Mint.", [["#cfd8e3", "#99f6e4"], ["#8d99ae", "#3b9d8f"]]),
  variant("sunny", "Sunny", "Cody in Gelb.", [["#cfd8e3", "#fde68a"], ["#8d99ae", "#c28a1d"]]),
  variant("violet", "Violet", "Cody in Violett.", [["#cfd8e3", "#c4b5fd"], ["#8d99ae", "#6d5bb5"]]),
];

// ---------------------------------------------------------------- Ausgabe
function build(pet) {
  const sheet = new Sheet(pet.states.length);
  pet.states.forEach((state, row) => {
    for (let f = 0; f < FRAMES; f++) pet.draw(sheet, state, row, f);
  });
  for (const [from, to] of pet.recolor ?? []) {
    for (let i = 0; i < sheet.buf.length; i += 4) {
      if (sheet.buf[i] === from[0] && sheet.buf[i + 1] === from[1] && sheet.buf[i + 2] === from[2] && sheet.buf[i + 3] === 255) {
        sheet.buf[i] = to[0];
        sheet.buf[i + 1] = to[1];
        sheet.buf[i + 2] = to[2];
      }
    }
  }
  const dir = join(PETS_DIR, pet.id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "sheet.png"), sheet.png());
  const states = {};
  pet.states.forEach((s, row) => {
    states[s] = { row, frames: FRAMES, fps: s === "working" ? 6 : s === "error" ? 8 : s === "idle" ? 3 : 5 };
  });
  writeFileSync(
    join(dir, "pet.json"),
    JSON.stringify(
      { id: pet.id, name: pet.name, author: pet.author, description: pet.description, sheet: "sheet.png", frame: [FW, FH], states },
      null,
      2,
    ) + "\n",
  );
  console.log(`✓ ${pet.id}: ${sheet.w}x${sheet.h}`);
  return sheet;
}

// Tray-Icon: Cody (idle, Frame 0) zugeschnitten und ganzzahlig vergrößert, quadratisch mit transparentem Rand.
function exportTrayIcon(sheet, size = 64) {
  let x0 = FW, y0 = FH, x1 = -1, y1 = -1;
  for (let y = 0; y < FH; y++)
    for (let x = 0; x < FW; x++)
      if (sheet.buf[(y * sheet.w + x) * 4 + 3] > 0) {
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const k = Math.max(1, Math.floor(size / Math.max(w, h)));
  const ox = Math.floor((size - w * k) / 2), oy = Math.floor((size - h * k) / 2);
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const si = ((y0 + y) * sheet.w + (x0 + x)) * 4;
      for (let dy = 0; dy < k; dy++)
        for (let dx = 0; dx < k; dx++) {
          const di = ((oy + y * k + dy) * size + (ox + x * k + dx)) * 4;
          sheet.buf.copy(out, di, si, si + 4);
        }
    }
  const dir = join(ROOT, "app", "src-tauri", "icons");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "tray.png"), encodePng(size, size, out));
  console.log("✓ tray.png");
}

// App-Icon (Quelle für `tauri icon`): Cody auf dunklem, abgerundetem Quadrat, 1024x1024.
function exportAppIcon(sheet, size = 1024) {
  let x0 = FW, y0 = FH, x1 = -1, y1 = -1;
  for (let y = 0; y < FH; y++)
    for (let x = 0; x < FW; x++)
      if (sheet.buf[(y * sheet.w + x) * 4 + 3] > 0) {
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const k = Math.floor((size * 0.7) / Math.max(w, h));
  const ox = Math.floor((size - w * k) / 2), oy = Math.floor((size - h * k) / 2);
  const out = Buffer.alloc(size * size * 4);
  const bg = hex("#14213d");
  const r = size * 0.22;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      // Rundung der Ecken
      const cx = Math.min(Math.max(x, r), size - r), cy = Math.min(Math.max(y, r), size - r);
      if (Math.hypot(x - cx, y - cy) > r) continue;
      const i = (y * size + x) * 4;
      out[i] = bg[0]; out[i + 1] = bg[1]; out[i + 2] = bg[2]; out[i + 3] = 255;
      const px = Math.floor((x - ox) / k), py = Math.floor((y - oy) / k);
      if (x >= ox && y >= oy && px < w && py < h) {
        const si = ((y0 + py) * sheet.w + (x0 + px)) * 4;
        if (sheet.buf[si + 3] > 0) sheet.buf.copy(out, i, si, si + 4);
      }
    }
  writeFileSync(join(ROOT, "app", "src-tauri", "app-icon.png"), encodePng(size, size, out));
  console.log("✓ app-icon.png");
}

for (const pet of pets) {
  const sheet = build(pet);
  if (pet.id === "cody") {
    exportTrayIcon(sheet);
    exportAppIcon(sheet);
  }
}

// Index aller Pets (jeder Ordner mit pet.json)
const index = readdirSync(PETS_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(PETS_DIR, d.name, "pet.json")))
  .map((d) => {
    const m = JSON.parse(readFileSync(join(PETS_DIR, d.name, "pet.json"), "utf8"));
    return { id: m.id, name: m.name, author: m.author, description: m.description };
  });
writeFileSync(join(PETS_DIR, "index.json"), JSON.stringify(index, null, 2) + "\n");
console.log(`✓ index.json (${index.length} Pets)`);
