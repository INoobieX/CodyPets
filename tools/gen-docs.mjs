// Erzeugt die animierten GIFs für die README aus den Sprite-Sheets (keine Abhängigkeiten).
// Aufruf im Repo-Root: node tools/gen-docs.mjs  ->  docs/img/*.gif
import { inflateSync } from "node:zlib";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "docs", "img");
const SCALE = 6;
const GAP = 3; // Abstand zwischen Pets im Gruppenbild (Sprite-Pixel)
mkdirSync(OUT, { recursive: true });

// ---------------------------------------------------------------- PNG lesen (8 Bit RGBA, wie von gen-pets.mjs erzeugt)
function decodePng(buf) {
  let pos = 8;
  let width = 0;
  let height = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("latin1", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || data[9] !== 6) throw new Error("nur 8-Bit-RGBA-PNGs unterstützt");
    } else if (type === "IDAT") idat.push(data);
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? out[y * stride + x - 4] : 0;
      const b = y > 0 ? out[(y - 1) * stride + x] : 0;
      const c = x >= 4 && y > 0 ? out[(y - 1) * stride + x - 4] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[y * stride + x] = v & 255;
    }
  }
  return { width, height, rgba: out };
}

// ---------------------------------------------------------------- GIF schreiben (GIF89a, Transparenz, Schleife)
function lzw(minCode, indices) {
  const clear = 1 << minCode;
  const eoi = clear + 1;
  const bytes = [];
  let cur = 0;
  let bits = 0;
  const emit = (code, size) => {
    cur |= code << bits;
    bits += size;
    while (bits >= 8) {
      bytes.push(cur & 255);
      cur >>>= 8;
      bits -= 8;
    }
  };
  let size = minCode + 1;
  let next = eoi + 1;
  let table = new Map();
  emit(clear, size);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = prefix * 256 + k;
    const hit = table.get(key);
    if (hit !== undefined) {
      prefix = hit;
      continue;
    }
    emit(prefix, size);
    if (next === 4096) {
      emit(clear, size);
      table = new Map();
      next = eoi + 1;
      size = minCode + 1;
    } else {
      if (next >= 1 << size) size++;
      table.set(key, next++);
    }
    prefix = k;
  }
  emit(prefix, size);
  emit(eoi, size);
  if (bits > 0) bytes.push(cur & 255);
  return bytes;
}

/** frames: Array von Pixel-Arrays (RGBA, w*h*4); delays in 1/100 s. */
function encodeGif(w, h, frames, delays) {
  // Palette aus allen deckenden Farben, Index 0 = transparent
  const colors = new Map();
  const palette = [[0, 0, 0]];
  const idxFrames = frames.map((rgba) => {
    const idx = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      if (rgba[i * 4 + 3] < 128) continue; // 0 = transparent
      const key = (rgba[i * 4] << 16) | (rgba[i * 4 + 1] << 8) | rgba[i * 4 + 2];
      let id = colors.get(key);
      if (id === undefined) {
        id = palette.length;
        colors.set(key, id);
        palette.push([rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]]);
      }
      idx[i] = id;
    }
    return idx;
  });
  if (palette.length > 256) throw new Error("zu viele Farben für GIF");
  let bitsPal = 2;
  while (1 << bitsPal < palette.length) bitsPal++;
  const out = [];
  const u16 = (n) => out.push(n & 255, (n >> 8) & 255);
  out.push(...Buffer.from("GIF89a"));
  u16(w);
  u16(h);
  out.push(0x80 | (bitsPal - 1), 0, 0); // globale Palette, Hintergrund 0, Seitenverhältnis 0
  for (let i = 0; i < 1 << bitsPal; i++) out.push(...(palette[i] ?? [0, 0, 0]));
  out.push(0x21, 0xff, 0x0b, ...Buffer.from("NETSCAPE2.0"), 0x03, 0x01, 0, 0, 0); // Endlosschleife
  idxFrames.forEach((idx, f) => {
    out.push(0x21, 0xf9, 0x04, (2 << 2) | 1, delays[f] & 255, delays[f] >> 8, 0, 0); // Hintergrund wiederherstellen, transparent = 0
    out.push(0x2c);
    u16(0);
    u16(0);
    u16(w);
    u16(h);
    out.push(0);
    out.push(bitsPal);
    const data = lzw(bitsPal, idx);
    for (let i = 0; i < data.length; i += 255) {
      const part = data.slice(i, i + 255);
      out.push(part.length, ...part);
    }
    out.push(0);
  });
  out.push(0x3b);
  return Buffer.from(out);
}

// ---------------------------------------------------------------- Frames aus dem Sheet
function frame(sheet, manifest, state, col, scale = SCALE) {
  const [fw, fh] = manifest.frame;
  const row = manifest.states[state].row;
  const out = new Uint8Array(fw * scale * fh * scale * 4);
  for (let y = 0; y < fh * scale; y++) {
    for (let x = 0; x < fw * scale; x++) {
      const sx = col * fw + Math.floor(x / scale);
      const sy = row * fh + Math.floor(y / scale);
      const src = (sy * sheet.width + sx) * 4;
      const dst = (y * fw * scale + x) * 4;
      for (let c = 0; c < 4; c++) out[dst + c] = sheet.rgba[src + c];
    }
  }
  return out;
}

const index = JSON.parse(readFileSync(join(ROOT, "pets", "index.json"), "utf8"));
const pets = index.map((p) => {
  const dir = join(ROOT, "pets", p.id);
  return {
    id: p.id,
    manifest: JSON.parse(readFileSync(join(dir, "pet.json"), "utf8")),
    sheet: decodePng(readFileSync(join(dir, "sheet.png"))),
  };
});

// 1. Cody pro Zustand
const cody = pets.find((p) => p.id === "cody");
for (const [state, st] of Object.entries(cody.manifest.states)) {
  const [fw, fh] = cody.manifest.frame;
  const frames = [];
  for (let c = 0; c < st.frames; c++) frames.push(frame(cody.sheet, cody.manifest, state, c));
  const delay = Math.round(100 / st.fps);
  writeFileSync(join(OUT, `cody-${state}.gif`), encodeGif(fw * SCALE, fh * SCALE, frames, frames.map(() => delay)));
}

// 2. Alle Pets nebeneinander (Zustand "idle")
{
  const [fw, fh] = cody.manifest.frame;
  const cell = fw * SCALE;
  const gap = GAP * SCALE;
  const width = pets.length * cell + (pets.length - 1) * gap;
  const height = fh * SCALE;
  const n = cody.manifest.states.idle.frames;
  const frames = [];
  for (let c = 0; c < n; c++) {
    const img = new Uint8Array(width * height * 4);
    pets.forEach((p, i) => {
      const f = frame(p.sheet, p.manifest, "idle", c % p.manifest.states.idle.frames);
      for (let y = 0; y < height; y++) {
        img.set(f.subarray(y * cell * 4, (y + 1) * cell * 4), (y * width + i * (cell + gap)) * 4);
      }
    });
    frames.push(img);
  }
  const delay = Math.round(100 / cody.manifest.states.idle.fps);
  writeFileSync(join(OUT, "pets.gif"), encodeGif(width, height, frames, frames.map(() => delay)));
}

console.log(`GIFs geschrieben nach ${OUT}`);
