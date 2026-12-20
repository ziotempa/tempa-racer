// TempaRacer per browser e Android. Porting completo di gioco.py, pedoni.py, decori.py, facce.py e
// scelta.py (Adafruit PyGamer, CircuitPython). Costanti, unita' (pixel per fotogramma) e logica sono
// quelle dell'originale: 30 fotogrammi al secondo fissi, mondo 160 x 128 pixel, griglia 80 x 64.
// Il disegno avviene in un buffer 160 x 128 (come lo schermo del PyGamer), poi ingrandito.
"use strict";

// ================================================================ costanti (gioco.py)
const TILE = 2, COLS = 80, ROWS = 64, W = 160, H = 128, FPS = 30;
const NCAR = 4, NCPU = NCAR - 1;
const MAX_SPEED = 1.7, MAX_SPEED_GRASS = 0.75, ACCEL_GRASS = 0.045;
const RALLY_GRIP = 0.35, RALLY_STEER = 0.25, RALLY_STEER_CPU = 0.5, RALLY_SCRUB = 0.4;
const RALLY_TURN = 1.15, RALLY_TURN_CPU = 1.3, RALLY_SKID = 0.15;
const JUMP_FROM = 0.9, JUMP_K = 4, LAND_SLOW = 0.9, DIP_SLOW = 0.92, DIP_GRIP = 0.5;
const SLOPE_G = 0.02, SLOPE_TOP = 0.15, WATER_TOP = 0.6, WATER_DRAG = 0.03, WATER_GRIP = 0.5, WET = 30;
const SLOPES = { SERPENTE: [[0.0, 1.0], [-0.70, 0.72]], CROCE: [[0.0, 1.0], [0.0, 1.0]],
                 ELLE: [[0.0, 1.0], [0.79, 0.61]] };
const TERR = "bchveuUdDam";
const TERR_CODES = new Set([...TERR].map(c => c.charCodeAt(0)));
const MAX_REVERSE = 0.7, ACCEL = 0.05, BRAKE = 0.14, DRAG = 0.02, DRAG_GRASS = 0.04;
const TURN_MAX = 0.20;
const GRIP_SLOW = 0.45, GRIP_FAST = 0.07, GRIP_BRAKE = 0.6, GRIP_GRASS = 0.05;
const DRIFT_FROM = 1.0, DRIFT_FROM_RALLY = 0.7, SCRUB = 0.012, SKID_SLIP = 0.22;
const SKID_V_ON = 1.3, SKID_V_OFF = 1.0, SKID_MAX = 1000, CAR_R = 3, ANGOLO = 30;
const STEER_LEVELS = [0.7, 1.0], STEER_MID_RALLY = 0.75, STEER_MID_SLOPE = 0.8;
const CPU_PACE = [1.00, 0.95, 1.04], CPU_EDGE = [0.95, 1.00, 0.92], CPU_SIDE = [-4, 4, 0];
const CPU_WOB = [0.0, 3.0, 0.0], REP_SIDE = [0, 0, 4, -4];
const AI_SKILL = 1.0, LOOK = 4, BRAKE_K = 0.8, BRAKE_K_RALLY = 1.2, PACE = 0.025, PACE_RALLY = 0.030;
const GHOST_EVERY = 4, GHOST_MAX = 600, GHOST_PACE = 1.05, GHOST_LOOK = 2;
const RUBBER_UP = 0.10, RUBBER_DOWN = 0.04, RUBBER_SEC = 3;
const AI_REACH = 18, AI_PASS = 40, AI_LOST = 40, BOT_TOP_MAX = 1.8, BOT_PACE_MAX = 1.25, PACE_CAP = 1.15;
const GATE_R = 28, LAPS = 5, COUNTDOWN = 2, FREEZE_MAN = 1.0, FREEZE_DOG = 0.5, FREEZE_ALL = true;
const NOMI = ["ONDE", "FORCINA", "CURVE HD", "CROCE", "ELLE", "SERPENTE"];
const NPISTE = 6;
const TPOS = [45, 49, 60, 112, 52, 50, 60, 56, 115, 30, 89, 6];
const CS = 9;
const PNOMI = ["GIOSAELE", "PANINO", "HCRUHC", "IL GUERCIO", "IL FRANCESE",
               "TEMPA", "IL GIOVANE", "IL BUONO", "L'ASSESSORE", "RASTAMAN"];

const PAL = [0x000000, 0x505058, 0x404048, 0x30A030, 0x207020, 0xA8A8A8, 0x686870, 0xF8F8F8,
  0xE02020, 0xF8D000, 0x60C0F8, 0x181818, 0xA0703C, 0x80562C, 0x6E8A30, 0x4E6A20, 0x9A8C78,
  0x5E5244, 0x2060E0, 0xD0A060, 0x6A4626, 0xB88450, 0xD8A870, 0x8A5E30, 0x5E3A1E, 0x3E6A8A,
  0x9CC8E8, 0x5A3C1E];

// ================================================================ utilita'
const abgr = c => (0xFF000000 | ((c & 0xFF) << 16) | (c & 0xFF00) | ((c >> 16) & 0xFF)) >>> 0;
const palABGR = (cols, t0) => { const p = new Uint32Array(cols.length); cols.forEach((c, i) => p[i] = abgr(c)); if (t0) p[0] = 0; return p; };
const pymod = (a, n) => ((a % n) + n) % n;
const randint = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const choice = a => a[Math.floor(Math.random() * a.length)];
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const ix = v => Math.floor(Math.trunc(v) / TILE);     // int(v) // TILE di Python

// ================================================================ schermo (buffer 160 x 128)
const cv = document.getElementById("screen");
const cctx = cv.getContext("2d");
const img = cctx.createImageData(W, H);
const PX = new Uint32Array(img.data.buffer);

function fillRect(x0, y0, w, h, c) {
  const a = abgr(c);
  for (let y = Math.max(0, y0); y < Math.min(H, y0 + h); y++)
    for (let x = Math.max(0, x0); x < Math.min(W, x0 + w); x++) PX[y * W + x] = a;
}
// disegna il fotogramma f (largo fw, alto fh) di un foglio di indici, con palette ABGR (0 = trasparente)
function blit(sheet, sw, f, fw, fh, pal, x0, y0, flip = false, scale = 1) {
  const ox = f * fw;
  for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
    const c = pal[sheet[y * sw + ox + (flip ? fw - 1 - x : x)]];
    if (!c) continue;
    for (let b = 0; b < scale; b++) {
      const yy = y0 + y * scale + b; if (yy < 0 || yy >= H) continue;
      for (let a = 0; a < scale; a++) {
        const xx = x0 + x * scale + a; if (xx < 0 || xx >= W) continue;
        PX[yy * W + xx] = c;
      }
    }
  }
}

// font 3 x 5 (FONT di gioco.py, piu' qualche segno per la schermata di scelta)
const FONT = {
  "A": "010101111101101", "C": "011100100100011", "D": "110101101101110",
  "E": "111100110100111", "F": "111100110100100", "G": "011100101101011",
  "H": "101101111101101", "I": "111010010010111", "L": "100100100100111",
  "M": "101111111101101", "N": "110101101101101", "O": "010101101101010",
  "P": "110101110100100", "R": "110101110101101", "S": "011100010001110",
  "T": "111010010010010", "V": "101101101101010", "B": "110101110101110",
  "Q": "010101101110011", "U": "101101101101111",
  "Z": "111001010100111", "0": "111101101101111",
  "1": "010110010010111", "2": "110001010100111", "3": "110001010001110",
  "4": "101101111001001", "5": "111100110001110", "6": "011100111101111",
  "7": "111001010010010", "8": "111101111101111", "9": "111101111001110",
  ".": "000000000000010", "-": "000000111000000", "Y": "101101010010010",
  "'": "010010000000000", "/": "001001010100100", "<": "001010100010001", ">": "100010001010100",
};
// scrive testo con lettere k volte piu' grandi (k = 1: 4 px a lettera, k = 2: 8 px): put(x, y) colora un pixel
function glyphs(text, x, y, k, put) {
  for (const ch of text) {
    const g = FONT[ch];
    if (g) for (let i = 0; i < 15; i++) if (g[i] === "1")
      for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) put(x + (i % 3) * k + a, y + Math.floor(i / 3) * k + b);
    x += 4 * k;
  }
}
function textPX(text, x, y, color, k) {
  const c = abgr(color);
  glyphs(text, x, y, k, (xx, yy) => { if (xx >= 0 && xx < W && yy >= 0 && yy < H) PX[yy * W + xx] = c; });
}

// ================================================================ piste (piste.txt)
const AB = (() => { let s = ""; for (let c = 32; c < 127; c++) if (c !== 39 && c !== 92) s += String.fromCharCode(c); return s; })();
const PISTE = (() => {
  const lines = PISTE_TXT.split(/\r?\n/), out = [];
  let i = 0;
  while (i < lines.length) {
    if (!lines[i].startsWith("@")) { i++; continue; }
    const h = lines[i].split(/\s+/), ln = lines[i + 1], map = new Uint8Array(COLS * ROWS);
    let k = 0;
    i += 2;
    while (i < lines.length && !lines[i].startsWith("@")) {
      let n = 0;
      for (const ch of lines[i]) {
        if (ch >= "0" && ch <= "9") n = n * 10 + ch.charCodeAt(0) - 48;
        else { const c = ch.charCodeAt(0); for (let r = 0; r < (n || 1); r++) map[k++] = c; n = 0; }
      }
      i++;
    }
    out.push({ sx: +h[1], sy: +h[2], sd: +h[3], rally: +h[4], ln, map });
  }
  return out;
})();

let TRACK = new Uint8Array(COLS * ROWS);
const base = new Uint32Array(W * H);          // pista disegnata (ABGR)

function tileAt(px, py) {                     // tile_at: codice della casella (35 = "#" fuori pista)
  const tx = ix(px), ty = ix(py);
  if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return 35;
  return TRACK[ty * COLS + tx];
}

// tile 2 x 2 (tiles2 di gioco.py)
const TILES = [
  () => 1, (x, y) => (x === 0 && y === 0 ? 2 : 1), () => 3, (x, y) => (x === y ? 4 : 3), () => 5, () => 6,
  (x, y) => ((x + y) % 2 === 0 ? 7 : 11), () => 8, () => 7, () => 12, (x, y) => (x === 1 && y === 0 ? 13 : 12),
  () => 14, (x, y) => (x !== y ? 15 : 14), (x, y) => (x + y < 2 ? 16 : 17), () => 17, () => 19, () => 20,
  (x, y) => (x === 1 && y === 0 ? 13 : 24), () => 21, () => 22, () => 23, () => 24, () => 25,
  (x, y) => (x === 1 && y === 0 ? 26 : 25), () => 27].map(g => [g(0, 0), g(1, 0), g(0, 1), g(1, 1)]);
const H_ROAD = 0, H_ROAD2 = 1, H_GRASS = 2, H_GRASS2 = 3, H_WALL = 4, H_WALL2 = 5, H_FIN = 6, H_RED = 7, H_WHITE = 8;
const H_DIRT = 9, H_DIRT2 = 10, H_SCRUB = 11, H_SCRUB2 = 12, H_ROCK = 13, H_ROCK2 = 14;
const H_CREST = 15, H_SHADE = 16, H_DIP = 17, H_UP = 18, H_UP2 = 19, H_DN = 20, H_DN2 = 21, H_WATER = 22, H_SHINE = 23, H_MUD = 24;
const TERR_T = [H_CREST, H_SHADE, H_SHADE, H_DIP, H_CREST, H_UP, H_UP2, H_DN, H_DN2, H_WATER, H_MUD];

function loadHi() {
  for (let ty = 0; ty < ROWS; ty++) for (let tx = 0; tx < COLS; tx++) {
    const code = TRACK[ty * COLS + tx], ch = String.fromCharCode(code);
    const v = (tx * 3 + ty * 5) % 7 === 0;
    let t;
    if (ch === "#") {
      if (tx === 0 || tx === COLS - 1 || ty === 0 || ty === ROWS - 1)
        t = rally ? H_ROCK2 : (Math.floor((tx + ty) / 2) % 2 === 0 ? H_RED : H_WHITE);
      else if (TRACK[(ty - 1) * COLS + tx] !== 35 || TRACK[ty * COLS + tx - 1] !== 35) t = rally ? H_ROCK : H_WALL2;
      else t = rally ? H_ROCK2 : H_WALL;
    } else if (ch === "g" || ch === "f") {
      t = rally ? ((tx * 2 + ty) % 5 === 0 ? H_SCRUB2 : H_SCRUB) : ((tx + ty * 3) % 5 === 0 ? H_GRASS2 : H_GRASS);
    } else if (ch === "F") t = H_FIN;
    else if (ch === "r") t = H_RED;
    else if (ch === "w") t = H_WHITE;
    else if (ch === "k") t = Math.floor((tx + ty) / 3) % 2 === 0 ? H_RED : H_WHITE;
    else if (TERR.includes(ch)) {
      t = TERR_T[TERR.indexOf(ch)];
      if (t === H_WATER && (tx * 3 + ty) % 5 === 0) t = H_SHINE;
    } else t = rally ? (v ? H_DIRT2 : H_DIRT) : (v ? H_ROAD2 : H_ROAD);
    const p = TILES[t];
    for (let j = 0; j < 4; j++) base[(ty * 2 + (j >> 1)) * W + tx * 2 + (j & 1)] = abgr(PAL[p[j]]);
  }
}

// ================================================================ sprite auto (make_sheet)
const CAR_SHEET = new Uint8Array(CS * 48 * CS);   // 48 fotogrammi 9 x 9 in fila
(() => {
  const half = (CS - 1) / 2, SW = CS * 48;
  [[3.6, -3.6, 0.6], [4.2, -3.1, 0.0], [3.0, -4.1, 1.1]].forEach(([front, rear, w0], k) => {
    for (let d = 0; d < 16; d++) {
      const a = d * Math.PI / 8, ca = Math.cos(a), sa = Math.sin(a);
      for (let y = 0; y < CS; y++) for (let x = 0; x < CS; x++) {
        const dx = x - half, dy = y - half, u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
        let col = 0;
        if (rear <= u && u <= front && Math.abs(v) <= 2.1) {
          col = 1;
          if (u > 1.6 && k) col = k === 1 ? 2 : 3;
          else if (u < -2.2 && k) col = k === 1 ? 3 : 2;
          if (w0 <= u && u <= 2.0 && Math.abs(v) <= 1.3) col = 6;
          else if (u > front - 1.0) col = k === 2 ? 5 : 4;
          else if (Math.abs(v) > 1.5 && Math.abs(u) > 1.6) col = 7;
        }
        CAR_SHEET[y * SW + (k * 16 + d) * CS + x] = col;
      }
    }
  });
})();
const carPal = (body, light, dark, nose, nose2) => palABGR([0, body, light, dark, nose, nose2, 0x60C0F8, 0x181818], true);
const CAR_PALS = [carPal(0xE02020, 0xF87070, 0x981010, 0xF8D000, 0xB09000),
  carPal(0x2060E0, 0x70A0F8, 0x103890, 0xF8F8F8, 0xA0A0A0),
  carPal(0x20B040, 0x70E090, 0x106828, 0xF8F8F8, 0xA0A0A0),
  carPal(0xE8C000, 0xF8E070, 0x907000, 0x181818, 0x404040)];
const SH_PAL = palABGR([0, 0x5A3C1E, 0x5A3C1E, 0x5A3C1E, 0x5A3C1E, 0x5A3C1E, 0x5A3C1E, 0x5A3C1E], true);
const FX_SHEET = new Uint8Array(CS * 4 * CS);
[[[0, 0, 1], [8, 0, 1], [0, 8, 1], [8, 8, 1], [4, 0, 2], [4, 8, 2]],
 [[1, 0, 1], [7, 0, 1], [0, 4, 2], [8, 4, 2], [1, 8, 1], [7, 8, 1], [0, 1, 2], [8, 7, 2]],
 [[0, 3, 3], [1, 6, 3], [8, 5, 3], [2, 8, 3]],
 [[1, 2, 3], [0, 6, 3], [7, 8, 3], [8, 2, 3]]].forEach((pts, f) => pts.forEach(([x, y, c]) => FX_SHEET[y * CS * 4 + f * CS + x] = c));
const FX_PAL = palABGR([0, 0xE8F4FF, 0x9CC8E8, 0xD8C098], true);

// ================================================================ sgommate e sangue (livello sopra la pista)
const skid = new Uint8Array(W * H);           // 0 niente, 1 sgommata, 2 sangue, 3 sangue scuro
const skidLx = new Uint8Array(SKID_MAX), skidLy = new Uint8Array(SKID_MAX);
let skidI = 0;
const skidPal = new Uint32Array(4);

function skidSet(x, y, v) { skid[y * W + x] = v; }
function skidDot(x, y) {
  x = Math.trunc(x); y = Math.trunc(y);
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return;
  const ch = TRACK[ty * COLS + tx];
  if (ch === 35 || ch === 70) return;
  const j = y * W + x;
  if (skid[j] === 1) return;
  const i = skidI, ox = skidLx[i];
  if (ox) skid[skidLy[i] * W + ox] = 0;
  skid[j] = 1;
  skidLx[i] = x; skidLy[i] = y;
  skidI = (i + 1) % SKID_MAX;
}

// ================================================================ scritte: riquadro centrale (lbl) e tempi (tm)
const LBL_W = 104, LBL_H = 34, LBL_X = (W - LBL_W) >> 1, LBL_Y = (H - LBL_H) >> 1;
const lbl = new Uint8Array(LBL_W * LBL_H);
const lblPal = [0, 0xF8F8F8, 0xF8D000, 0x000000];
let lblShown = false, lblT0 = true;           // lblT0: colore 0 trasparente
let lblTimer = 0;
const lput = c => (x, y) => { if (x >= 0 && x < LBL_W && y >= 0 && y < LBL_H) lbl[y * LBL_W + x] = c; };
function write(text, y, color) { glyphs(text, (LBL_W - text.length * 8 + 2) >> 1, y, 2, lput(color)); }
function writeSmall(text, y, color) { glyphs(text, (LBL_W - text.length * 4 + 1) >> 1, y, 1, lput(color)); }

function colonna(a, ca, b, cb, c, cc, small) {
  lblPal[1] = 0xF8F8F8;
  lblT0 = true;
  lbl.fill(0);
  const x0 = (LBL_W - 40) >> 1;
  for (let y = 0; y < LBL_H; y++) for (let x = x0; x < x0 + 40; x++) lbl[y * LBL_W + x] = 3;
  write(a, 1, ca);
  write(b, 12, cb);
  if (small) writeSmall(c, 25, cc); else write(c, 23, cc);
  lblShown = true;
}
function vince(nome) {
  colonna("VINCE", 1, "", 1, LAPS + " GIRI", 2, true);
  if (nome.length > 10 && nome.includes(" ")) {
    const i = nome.indexOf(" ");
    writeSmall(nome.slice(0, i), 13, 1);
    writeSmall(nome.slice(i + 1), 19, 1);
  } else writeSmall(nome, 16, 1);
}
function countBox(n) {
  lbl.fill(0);
  const x0 = ((LBL_W - 8 + 2) >> 1) - 4;
  for (let y = 0; y < 16; y++) for (let x = x0; x < x0 + 14; x++) lbl[y * LBL_W + x] = 3;
  write(String(n), 3, 2);
}

const TM_PAL = [0x181818, 0xF86060, 0x60A8F8, 0x60D880, 0xF8D840, 0xC8C8C8];
const TM_ABGR = TM_PAL.map(abgr);
const tm = new Uint8Array(40 * 13);
let tmX = 0, tmY = 0;
const tput = c => (x, y) => { if (x >= 0 && x < 40 && y >= 0 && y < 13) tm[y * 40 + x] = c; };
function tiny(text, x, y, color) { glyphs(text, x, y, 1, tput(color)); }
const tempo = ms => { ms = Math.min(ms, 99999); return Math.floor(ms / 1000) + "." + String(Math.floor(ms % 1000 / 10)).padStart(2, "0"); };

function drawTimes() {
  tm.fill(0);
  const b0 = trackN * NCAR;
  tiny("GIRI", 1, 1, 5);
  for (let k = 0; k < NCAR; k++) tiny(String(Math.min(CARS[k].laps + 1, LAPS)), 19 + 6 * k, 1, k + 1);
  let kb = -1;
  for (let k = 0; k < NCAR; k++) if (best[b0 + k] && (kb < 0 || best[b0 + k] < best[b0 + kb])) kb = k;
  tiny("TOP", 1, 7, 5);
  if (kb < 0) tiny("--.--", 15, 7, 5);
  else tiny(tempo(best[b0 + kb]), 15, 7, kb + 1);
}

// ================================================================ risultati (schermata nera)
const RT = [0, 0, 0], RK = [0, 0, 0];
let resShown = false;
const res = new Uint8Array(W * H);
const resPal = [0x000000, 0xF8F8F8, 0xF8D000, 0];
function raceLap(k, lap) {
  for (let r = 0; r < 3; r++) if (!RT[r] || lap < RT[r]) {
    for (let j = 2; j > r; j--) { RT[j] = RT[j - 1]; RK[j] = RK[j - 1]; }
    RT[r] = lap; RK[r] = k;
    return;
  }
}
function big(text, y, color, x = -1) {
  if (x < 0) x = (W - text.length * 8 + 2) >> 1;
  glyphs(text, x, y, 2, (xx, yy) => { if (xx >= 0 && xx < W && yy >= 0 && yy < H) res[yy * W + xx] = color; });
}
// faccine della scelta piloti (20 x 23) accanto ai nomi in classifica: piccole (meta') nelle righe, intera per il vincitore
const RES_FAC = { b: b64(ASSETS.faccine.data), pal: palABGR(ASSETS.faccine.pal, false) };
let resIcons = [];
function drawResIcons() {
  for (const [p, x0, y0, h] of resIcons)
    for (let y = 0; y < h; y++) for (let x = 0; x < 20; x++) {
      const xx = x0 + x, yy = y0 + y;
      if (xx >= 0 && xx < W && yy >= 0 && yy < H) PX[yy * W + xx] = RES_FAC.pal[RES_FAC.b[y * 200 + (p - 1) * 20 + x]];
    }
}
function small(text, y, color, x = -1) {
  if (x < 0) x = (W - text.length * 4 + 1) >> 1;
  glyphs(text, x, y, 1, (xx, yy) => { if (xx >= 0 && xx < W && yy >= 0 && yy < H) res[yy * W + xx] = color; });
}
// classifica: faccine a grandezza piena (20 x 23, nelle righe 20 x 20), titoli piccoli per fare spazio
function risultati() {
  res.fill(0);
  resPal[3] = TM_PAL[win + 1];
  resShown = true;
  resIcons = [[PILOTI[win], 2, 1, 23]];
  big("VINCITORE", 2, 2, 26);
  big(PNOMI[PILOTI[win] - 1], 13, 3, 26);
  small("GIRI MIGLIORI", 27, 2);
  for (let r = 0; r < 3; r++) if (RT[r]) {
    const y = 34 + 21 * r;
    resIcons.push([PILOTI[RK[r]], 2, y, 20]);
    big(PNOMI[PILOTI[RK[r]] - 1], y + 5, 1, 25);
    const t = tempo(RT[r]);
    big(t, y + 5, 1, W - 2 - t.length * 8);
  }
  let bt = 0, bp = 0;
  for (let p = 1; p <= 10; p++) {
    const f = fileGet(NOMI[trackN].replace(/ /g, "_") + giriTag(NOMI[trackN]) + "_" + p + "_1.bin");
    if (f && f.length >= 4) {
      const t = (f[0] | f[1] << 8 | f[2] << 16 | f[3] << 24) & 0x7FFFFFFF;
      if (t && (!bt || t < bt)) { bt = t; bp = p; }
    }
  }
  for (let k = 0; k < NCAR; k++) if (GT[3 * k] && (!bt || GT[3 * k] < bt)) { bt = GT[3 * k]; bp = PILOTI[k]; }
  small("MIGLIORE DI SEMPRE", 99, 2);
  if (bt) {
    resIcons.push([bp, 2, 106, 20]);
    big(PNOMI[bp - 1], 111, 1, 25);
    const t = tempo(bt);
    big(t, 111, 1, W - 2 - t.length * 8);
  }
}

// ================================================================ file dei giri (memoria del browser)
// Come /giri/PISTA_P_R.bin sul PyGamer: 4 byte di tempo (little-endian, bit alto = fatto da CPU 1),
// poi 3 byte per punto. Qui stanno in localStorage, in base64.
const STORE = "tempa_giri_v1";
let FILES = {};
try { FILES = JSON.parse(localStorage.getItem(STORE) || "{}") || {}; } catch (e) { FILES = {}; }
function fileGet(name) { const s = FILES[name]; if (!s) return null; try { return b64(s); } catch (e) { return null; } }
function filePut(name, bytes) { let s = ""; for (const b of bytes) s += String.fromCharCode(b); FILES[name] = btoa(s); }
function fileDel(name) { delete FILES[name]; }
function filesFlush() { try { localStorage.setItem(STORE, JSON.stringify(FILES)); } catch (e) { /* pieno o vietato: restano in memoria */ } }

// ================================================================ stato
let PILOTI = [1, 2, 3, 4];
let trackN = 0, rally = 0, slopes = null, state = 0, cnt = 0, win = -1, stopT = 0, frame = 0;
let simMs = 0;                                 // orologio del gioco: avanza di 1000/30 ms a fotogramma
const ticks = () => Math.round(simMs);
let cps = [], fin = 0, goal = 6000, useG = false;
let path = new Uint8Array(0), pathN = 0, ptSec = 0.1;
let gp = null, gpK = 0;
const best = new Array(NCAR * NPISTE).fill(0);
let botTop, botPace, cpuBest;
function resetMemory() {                       // come un'accensione del PyGamer
  botTop = Array.from({ length: NCPU * NPISTE }, (_, i) => 1.6 * CPU_PACE[i % NCPU]);
  botPace = Array.from({ length: NCPU * NPISTE }, (_, i) => GHOST_PACE * CPU_PACE[i % NCPU]);
  cpuBest = new Array(NCPU * NPISTE).fill(0);
  best.fill(0);
}
resetMemory();
const rec = new Uint8Array(3 * GHOST_MAX), rec1 = new Uint8Array(3 * GHOST_MAX);
let recN = 0, recT = 0, rec1N = 0, rec1T = 0;
const GT = new Array(3 * NCAR).fill(0), GS = new Array(3 * NCAR).fill(null), GM = new Array(3 * NCAR).fill(0);
const gNew = new Array(NCAR).fill(false);

// ================================================================ auto
class Car {
  constructor(k, top) {
    this.k = k; this.top = top;
    this.x = this.y = this.h = this.vx = this.vy = this.speed = 0;
    this.gx = this.gy = 0;
    this.stuck = this.back = this.cp = 0; this.tries = this.idle = 0;
    this.t0 = this.gate = 0; this.onf = false; this.laps = 0; this.sk = 0; this.pi = 0; this.rb = 1.0;
    this.frz = 0; this.cs = 1; this.sn = 0; this.skon = false; this.urto = false; this.bk = 0; this.vt = 0;
    this.mode = 0; this.rp = null; this.rs = this.rr = -1; this.ri = this.rf = this.rt = 0; this.ig = 0;
    this.ax = this.ay = this.ux = this.uy = 0; this.nx = this.ny = 0; this.px = this.py = 0; this.so = this.st = 0;
    this.terrainReset();
  }
  terrainReset() { this.z = this.za = 0; this.tl = 0; this.ox = this.oy = 0; this.fxf = -1; this.wet = this.dust = this.vb = 0; this.on = "."; }
}
function place(c, x, y, d) {
  c.x = x; c.y = y; c.h = d; c.vx = c.vy = c.speed = 0; c.gx = c.x; c.gy = c.y;
  c.stuck = c.back = c.cp = 0; c.tries = c.idle = 0; c.frz = 0; c.rb = 1.0;
  const a = c.h * Math.PI / 8; c.cs = Math.cos(a); c.sn = Math.sin(a);
  c.skon = c.urto = false;
  c.terrainReset();
}
const me = new Car(0, 1.0);
const BOTS = [1, 2, 3].map(k => new Car(k, 1.6 * CPU_PACE[k - 1]));
const CARS = [me, ...BOTS];
const GRID = [[9, 0], [-9, 0], [0, -12], [9, -12], [-9, -12], [14, 0], [-14, 0],
  [0, -24], [9, -24], [-9, -24], [14, -12], [-14, -12]];
const COPPIE = [];
for (let i = 0; i < NCAR; i++) for (let j = i + 1; j < NCAR; j++) COPPIE.push([i, j]);
const capo = new Array(COPPIE.length).fill(-1), vicini = new Array(COPPIE.length).fill(false);
let meFermo = 0;
const WH = new Array(NCAR).fill(0);

// Quante caselle-muro tocca l'auto (prima si guardavano solo i 4 spigoli: un ostacolo stretto come la base di una
// bandiera poteva finire in mezzo all'auto e incastrarla).
function overlap(x, y) {
  const x0 = ix(x - CAR_R), x1 = ix(x + CAR_R), y0 = ix(y - CAR_R), y1 = ix(y + CAR_R);
  if (x0 < 0 || y0 < 0 || x1 >= COLS || y1 >= ROWS) return 99;
  let n = 0;
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0, r = ty * COLS; tx <= x1; tx++) if (TRACK[r + tx] === 35) n++;
  return n;
}
function blocked(x, y) { return overlap(x, y) > 0; }
function wrap(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }

// step(): un fotogramma di fisica, riga per riga come in gioco.py.
// t e c.on imitano Python: numero (codice) fuori dal ramo rally, lettera dentro.
function step(c, steer, accelOn, brakeOn) {
  let px = c.x, py = c.y, heading = c.h, vx = c.vx, vy = c.vy;
  const tx = ix(px), ty = ix(py);
  let t = (tx >= 0 && tx < COLS && ty >= 0 && ty < ROWS) ? TRACK[ty * COLS + tx] : 35;
  const onGrass = t === 103 || t === 102;
  let top = (onGrass ? MAX_SPEED_GRASS : MAX_SPEED) * c.top;
  let gk = 1.0;
  c.tl = c.ox = c.oy = 0;
  c.fxf = -1;
  const air = c.z > 0;
  if (air) { steer = 0; accelOn = false; brakeOn = false; gk = 0; }
  let v = Math.sqrt(vx * vx + vy * vy);
  if (air) {
    c.z -= 1;
    const f = 1 - c.z / c.za;
    c.oy = -Math.trunc(2.4 * Math.sin(f * Math.PI) + 0.5);
    c.tl = f < 0.3 ? 1 : f > 0.75 ? 2 : 0;
    if (c.z === 0) { vx *= LAND_SLOW; vy *= LAND_SLOW; v *= LAND_SLOW; c.dust = 5; }
  } else if (rally && TERR_CODES.has(t)) {
    t = String.fromCharCode(t);
    if (t === "b") {
      if (c.on !== "b" && v > JUMP_FROM) c.z = c.za = Math.max(3, Math.trunc(v * JUMP_K));
      c.tl = 1;
      c.oy = v > 0.3 ? -1 : 0;
    } else if (t === "c" || t === "h") {
      c.tl = 2;
    } else if (t === "v") {
      if (c.on !== "v") { vx *= DIP_SLOW; vy *= DIP_SLOW; v *= DIP_SLOW; }
      gk = DIP_GRIP;
      c.oy = 1;
      if (v > 1.0) c.fxf = 2 + Math.floor(c.vb / 3) % 2;
    } else if (t === "e") {
      c.tl = 1;
      c.oy = v > 0.8 ? -1 : 0;
    } else if (t === "a") {
      top *= WATER_TOP;
      gk = WATER_GRIP;
      if (v > 0.05) { vx *= 1 - WATER_DRAG; vy *= 1 - WATER_DRAG; v *= 1 - WATER_DRAG; }
      if (c.on !== "a") c.vb = 0;
      const k = Math.floor(c.vb / 5) % 4;
      c.tl = [2, 0, 1, 0][k];
      c.oy = [1, 0, -1, 0][k];
      if (v > 0.3) { c.fxf = Math.floor(c.vb / 3) % 2; c.wet = WET; }
    } else if ("uUdD".includes(t)) {
      const g = slopes;
      if (g) {
        const [gx, gy] = (t === "u" || t === "U") ? g[0] : g[1];
        const dn = c.cs * gx + c.sn * gy;
        top *= 1 + SLOPE_TOP * dn;
        vx += gx * SLOPE_G; vy += gy * SLOPE_G;
        v = Math.sqrt(vx * vx + vy * vy);
        c.tl = dn < -0.3 ? 1 : dn > 0.3 ? 2 : 0;
        if (v > 0.4) {
          if (dn > 0.3) {
            c.oy = randint(-1, 1);
            c.ox = Math.random() < 0.15 ? 1 : 0;
            if (c.vb % 8 < 2) c.fxf = 2 + Math.floor(c.vb / 8) % 2;
          } else {
            c.oy = [0, -1, 0, 1][c.vb % 4];
            if (c.vb % 12 === 0) c.fxf = 3;
          }
        }
      }
    }
  }
  if (c.dust) { c.dust -= 1; c.fxf = 2 + c.dust % 2; }
  c.vb += 1;
  const fwd = vx * c.cs + vy * c.sn;

  let fx, fy, a;
  if (steer) {
    const turn = steer * TURN_MAX * Math.min(1.0, v / 0.5) * (rally ? (c.k ? RALLY_TURN_CPU : RALLY_TURN) : 1.0);
    heading = pymod(heading + (fwd >= 0 ? turn : -turn), 16);
    a = heading * Math.PI / 8;
    fx = Math.cos(a); fy = Math.sin(a);
    c.cs = fx; c.sn = fy;
  } else {
    fx = c.cs; fy = c.sn;
    a = heading * Math.PI / 8;
  }

  let slip = 0.0;
  if (v > 0.05) {
    let vang = Math.atan2(vy, vx);
    const target = fwd >= 0 ? a : a + Math.PI;
    slip = wrap(target - vang);
    const d0 = rally ? DRIFT_FROM_RALLY : DRIFT_FROM;
    const k = Math.min(1.0, Math.max(0.0, (v - d0) / (MAX_SPEED - d0)));
    let grip = GRIP_SLOW + (GRIP_FAST - GRIP_SLOW) * k;
    if (brakeOn && fwd > 1.0 && Math.abs(steer) > 0.3) grip *= GRIP_BRAKE;
    if (rally) {
      grip *= 1 - (1 - RALLY_GRIP) * Math.min(1.0, k * 3);
      grip *= 1 - (c.k ? RALLY_STEER_CPU : RALLY_STEER) * Math.abs(steer) * Math.min(1.0, k * 3);
    }
    if (onGrass) grip = GRIP_GRASS;
    grip *= gk;
    vang += slip * grip;
    v *= 1 - SCRUB * (rally ? RALLY_SCRUB : 1.0) * Math.abs(Math.sin(slip));
    vx = Math.cos(vang) * v; vy = Math.sin(vang) * v;
  }

  if (accelOn) {
    const acc = onGrass ? ACCEL_GRASS : ACCEL;
    vx += fx * acc; vy += fy * acc;
  } else if (brakeOn) {
    if (fwd > 0.05) {
      const nv = Math.max(0.0, v - BRAKE);
      if (v) { vx = vx / v * nv; vy = vy / v * nv; } else { vx = 0; vy = 0; }
    } else {
      vx -= fx * ACCEL * 0.6; vy -= fy * ACCEL * 0.6;
    }
  }
  v = Math.sqrt(vx * vx + vy * vy);
  if (!accelOn && !(brakeOn && fwd <= 0.05) && v > 0) {
    const nv = Math.max(0.0, v - (onGrass ? DRAG_GRASS : DRAG));
    vx = vx / v * nv; vy = vy / v * nv; v = nv;
  }
  const lim = (vx * fx + vy * fy) >= 0 ? top : MAX_REVERSE;
  if (v > lim) {
    const nv = Math.max(lim, v - 0.15);
    vx = vx / v * nv; vy = vy / v * nv;
  }
  c.speed = vx * fx + vy * fy;

  c.sk = v > 0.6 ? Math.min(1.0, Math.max(0.0, Math.abs(slip) - (rally ? RALLY_SKID : SKID_SLIP)) * 3) : 0.0;
  if (brakeOn && fwd > 1.0) c.sk = Math.max(c.sk, 0.6);
  if (c.skon) { if (v < SKID_V_OFF) c.skon = false; }
  else if (v > SKID_V_ON) c.skon = true;
  if (air) c.sk = 0.0;
  else if (c.wet && t !== "a") {
    c.wet -= 1;
    if (c.wet % 2 === 0 && v > 0.3)
      for (const side of [-1.8, 1.8]) skidDot(px - fx * 2.5 - fy * side, py - fy * 2.5 + fx * side);
  }
  if (c.sk > 0 && c.skon) {
    if (c.k) {
      if (c.vb & 1) {
        skidDot(px - fx * 2.5 - fy * 1.8, py - fy * 2.5 + fx * 1.8);
        skidDot(px - fx * 2.5 + fy * 1.8, py - fy * 2.5 - fx * 1.8);
      }
    } else {
      for (const side of [-1.8, 1.8]) {
        const wx = px - fx * 2.5 - fy * side, wy = py - fy * 2.5 + fx * side;
        skidDot(wx, wy);
        skidDot(wx + vx * 0.5, wy + vy * 0.5);
      }
    }
  }

  const nx = px + vx, ny = py + vy, ov = overlap(px, py);
  if (ov > 0 && ov < 99 && overlap(nx, ny) <= ov) { px = nx; py = ny; }   // gia' dentro un ostacolo: lascialo uscire, mai incastrato
  else if (!blocked(nx, ny)) { px = nx; py = ny; }
  else if (!blocked(nx, py)) { px = nx; vx *= 0.7; vy = -vy * 0.3; c.urto = true; }
  else if (!blocked(px, ny)) { py = ny; vy *= 0.7; vx = -vx * 0.3; c.urto = true; }
  else { vx = -vx * 0.3; vy = -vy * 0.3; c.urto = true; }
  c.x = px; c.y = py; c.h = heading; c.vx = vx; c.vy = vy;
  c.on = t;
}

function bump(p, q) {
  if (p.mode && q.mode) return;
  const dx = q.x - p.x;
  if (dx > 6 || dx < -6) return;
  const dy = q.y - p.y;
  if (dy > 6 || dy < -6) return;
  const dd = dx * dx + dy * dy;
  if (dd >= 36 || dd < 0.0001) return;
  p.urto = q.urto = true;
  const dist = Math.sqrt(dd), nx = dx / dist, ny = dy / dist, push = (6 - dist) / 2;
  if (!p.frz && !blocked(p.x - nx * push, p.y - ny * push)) { p.x -= nx * push; p.y -= ny * push; }
  if (!q.frz && !blocked(q.x + nx * push, q.y + ny * push)) { q.x += nx * push; q.y += ny * push; }
  const rel = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny;
  if (rel < 0) {
    const j = -0.75 * rel;
    if (!p.frz) { p.vx -= j * nx; p.vy -= j * ny; }
    if (!q.frz) { q.vx += j * nx; q.vy += j * ny; }
  }
}

// ================================================================ giri dei personaggi (fantasmi)
// Versione dei giri registrati (fantasmi e giri che rifanno le CPU verde e gialla). Ogni giro salvato porta
// nel nome la versione della fisica e quella della sua pista. Se una delle due cambia, i giri vecchi non si usano
// piu' (restano archiviati in memoria, non vengono cancellati) e il prossimo record diventa il nuovo fantasma.
// Alza GIRI_FISICA quando cambia la guida per tutte le piste, PISTA_REV quando cambia la forma di una pista.
// Un cambio di grafica o di comandi non tocca i giri. Fisica 1 e pista 1 = giri di prima (nome senza etichetta).
const GIRI_FISICA = 1;
const PISTA_REV = { FORCINA: 2 };   // FORCINA 2 = muretti nei due prati centrali (dicembre 2026)
function giriTag(n) { const f = GIRI_FISICA, r = PISTA_REV[n] || 1; return f === 1 && r === 1 ? "" : "_v" + f + "." + r; }
const gFile = (k, r) => { const n = NOMI[trackN];
  return n.replace(/ /g, "_") + giriTag(n) + "_" + PILOTI[k] + "_" + (r + 1) + ".bin"; };

function gLoad() {
  for (let k = 0; k < NCAR; k++) {
    gNew[k] = false;
    for (let r = 0; r < 3; r++) {
      const i = 3 * k + r;
      GT[i] = 0; GS[i] = null;
      const f = fileGet(gFile(k, r));
      if (f && f.length >= 4) {
        const t = (f[0] | f[1] << 8 | f[2] << 16 | f[3] << 24) >>> 0;
        if (t) { GT[i] = t & 0x7FFFFFFF; GS[i] = f.slice(4); GM[i] = t >>> 31; }
      }
    }
  }
}
function lapGet(k, r) {
  const s = GS[3 * k + r];
  if (!s) return null;
  if (s.length % 3 === 0 && s.length / 3 >= 8 && s.length / 3 < GHOST_MAX) return s;
  GT[3 * k + r] = 0; GS[3 * k + r] = null;
  return null;
}
function lapAdd(k, lap, buf, n) {
  if (!(n >= 8 && n < GHOST_MAX)) return -1;
  const i = 3 * k;
  for (let r = 0; r < 3; r++) if (!GT[i + r] || lap < GT[i + r]) {
    for (let j = 2; j > r; j--) { GT[i + j] = GT[i + j - 1]; GS[i + j] = GS[i + j - 1]; GM[i + j] = GM[i + j - 1]; }
    GT[i + r] = lap; GM[i + r] = k; GS[i + r] = buf.slice(0, 3 * n);
    gNew[k] = true;
    return r;
  }
  return -1;
}
function gSave() {
  let any = false;
  for (let k = 0; k < NCAR; k++) {
    if (!gNew[k]) continue;
    gNew[k] = false; any = true;
    for (let r = 0; r < 3; r++) {
      const i = 3 * k + r, s = GS[i], name = gFile(k, r);
      if (!s) { fileDel(name); continue; }
      const t = (GT[i] | GM[i] << 31) >>> 0, b = new Uint8Array(4 + s.length);
      b[0] = t & 255; b[1] = t >>> 8 & 255; b[2] = t >>> 16 & 255; b[3] = t >>> 24 & 255;
      b.set(s, 4);
      filePut(name, b);
    }
  }
  if (any) filesFlush();
}
function gpPick() {
  for (const k of [1, 0]) for (let r = 0; r < 3; r++) {
    const i = 3 * k + r;
    if (GT[i] && !GM[i]) { const g = lapGet(k, r); if (g) return [g, k]; }
  }
  return [null, 0];
}
function gpSet(g, k) { gp = g; gpK = k; if (useG) setPath(); }
const repHas = c => GT[3 * c.k] || GT[2 + c.k];
function repLap(c) {
  const i = 3 * c.k;
  const m = (GT[i] > 0) + (GT[i + 1] > 0) + (GT[i + 2] > 0);
  let j;
  if (m) { c.rr = (c.rr + 1) % m; j = i + c.rr; } else j = 2 + c.k;
  if (j === c.rs && c.rp) return c.rp;
  const g = lapGet(Math.floor(j / 3), j % 3);
  if (g) c.rs = j;
  return g;
}
function record1(c) {
  if (rec1T === 0 && rec1N < GHOST_MAX) {
    const i = 3 * rec1N;
    rec1[i] = Math.max(0, Math.min(255, Math.trunc(c.x)));
    rec1[i + 1] = Math.max(0, Math.min(255, Math.trunc(c.y)));
    rec1[i + 2] = Math.min(255, Math.trunc(Math.sqrt(c.vx * c.vx + c.vy * c.vy) * 100));
    rec1N++;
  }
  rec1T = (rec1T + 1) % GHOST_EVERY;
}
function recReset() { recN = recT = 0; }
function record() {
  if (recT === 0 && recN < GHOST_MAX) {
    const i = 3 * recN;
    rec[i] = Math.max(0, Math.min(255, Math.trunc(me.x)));
    rec[i + 1] = Math.max(0, Math.min(255, Math.trunc(me.y)));
    rec[i + 2] = Math.min(255, Math.trunc(Math.sqrt(me.vx * me.vx + me.vy * me.vy) * 100));
    recN++;
  }
  recT = (recT + 1) % GHOST_EVERY;
}

// ================================================================ guida del computer
const LOST_WIN = 60;
function sideOff(c) {
  const k = c.k - 1;
  if (!k && gpK) return 0.0;
  const w = CPU_WOB[k];
  return CPU_SIDE[k] + (w ? w * Math.sin(frame * 0.07 + k * 2.1) : 0.0);
}
function aim(c, x, y, sx, sy) {
  const off = sideOff(c);
  if (off) {
    const d = Math.sqrt(sx * sx + sy * sy);
    if (d) {
      const nx = x - sy / d * off, ny = y + sx / d * off, tx = ix(nx), ty = ix(ny);
      if (tx >= 0 && tx < COLS && ty >= 0 && ty < ROWS && TRACK[ty * COLS + tx] !== 35) { x = nx; y = ny; }
    }
  }
  c.gx = x; c.gy = y;
}
function aiTarget(c) {
  const n = cps.length;
  if (!n) return;
  let [x, y] = cps[c.cp];
  let [px, py] = cps[pymod(c.cp - 1, n)];
  const d1 = (x - c.x) ** 2 + (y - c.y) ** 2, k2 = (c.cp + 1) % n, [x2, y2] = cps[k2];
  if (d1 < AI_REACH * AI_REACH || (d1 < AI_PASS * AI_PASS && (c.x - x) * (x - px) + (c.y - y) * (y - py) > 0)) {
    c.cp = k2;
    c.tries = c.idle = 0;
    px = x; py = y; x = x2; y = y2;
  }
  aim(c, x, y, x - px, y - py);
}
function clearLine(x1, y1, x2, y2) {
  let dx = x2 - x1, dy = y2 - y1;
  const n = Math.trunc(Math.sqrt(dx * dx + dy * dy) / 3) + 1;
  dx /= n; dy /= n;
  for (let i = 1; i <= n; i++) {
    const tx = ix(x1 + dx * i), ty = ix(y1 + dy * i);
    if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS || TRACK[ty * COLS + tx] === 35) return false;
  }
  return true;
}
function wideLine(x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, d = Math.sqrt(dx * dx + dy * dy) || 1.0, ox = -dy / d * CAR_R, oy = dx / d * CAR_R;
  return clearLine(x1, y1, x2, y2) && clearLine(x1 + ox, y1 + oy, x2 + ox, y2 + oy) && clearLine(x1 - ox, y1 - oy, x2 - ox, y2 - oy);
}
function best3(c, usePath, n, i0, w, stp, sameDir) {
  let j1 = -1, j2 = -1, j3 = -1, d1 = 1e9, d2 = 1e9, d3 = 1e9;
  const cx = c.x, cy = c.y, vx = c.vx, vy = c.vy;
  let a, b;
  if (n > 2 * w + 1) { a = i0 - w; b = i0 + w + 1; } else { a = 0; b = n; }
  for (let jj = a; jj < b; jj += stp) {
    const j = pymod(jj, n);
    let x, y;
    if (usePath) { x = path[3 * j]; y = path[3 * j + 1]; } else { x = cps[j][0]; y = cps[j][1]; }
    if (sameDir) {
      let sx, sy;
      if (usePath) { const q = 3 * ((j + 1) % n); sx = path[q] - x; sy = path[q + 1] - y; }
      else { const p = cps[pymod(j - 1, n)]; sx = x - p[0]; sy = y - p[1]; }
      if (sx * vx + sy * vy < 0) continue;
    }
    const d = (x - cx) ** 2 + (y - cy) ** 2;
    if (d < d3) {
      if (d < d2) {
        d3 = d2; j3 = j2;
        if (d < d1) { d2 = d1; j2 = j1; d1 = d; j1 = j; } else { d2 = d; j2 = j; }
      } else { d3 = d; j3 = j; }
    }
  }
  return [j1, j2, j3];
}
const pt = (usePath, j) => usePath ? [path[3 * j], path[3 * j + 1]] : [cps[j][0], cps[j][1]];
function aiRescue(c) {
  if (useG) {
    for (const j of best3(c, true, pathN, c.pi, LOST_WIN, 2, false))
      if (j >= 0 && clearLine(c.x, c.y, path[3 * j], path[3 * j + 1])) { c.pi = j; return; }
    return;
  }
  for (const j of best3(c, false, cps.length, c.cp, LOST_WIN, 1, false))
    if (j >= 0 && clearLine(c.x, c.y, cps[j][0], cps[j][1])) { c.cp = j; c.gx = cps[j][0]; c.gy = cps[j][1]; return; }
}
function lostOk(c, j) {
  const [x, y] = pt(useG, j);
  if (clearLine(c.x, c.y, x, y)) { if (useG) c.pi = j; else c.cp = j; return true; }
  return false;
}
function lost(c) {
  let n, i0, x, y;
  if (useG) { n = pathN; i0 = c.pi; x = path[3 * i0]; y = path[3 * i0 + 1]; }
  else { n = cps.length; i0 = c.cp; x = cps[i0][0]; y = cps[i0][1]; }
  if (!n || (x - c.x) ** 2 + (y - c.y) ** 2 <= AI_LOST * AI_LOST) return;
  for (const j of best3(c, useG, n, i0, LOST_WIN, 1, true)) { if (j < 0) break; if (lostOk(c, j)) return; }
  const a = best3(c, useG, n, 0, n, 1, true);
  for (const j of a) if (j >= 0 && lostOk(c, j)) return;
  for (const j of best3(c, useG, n, 0, n, 1, false)) if (j >= 0 && !a.includes(j) && lostOk(c, j)) return;
}
function nearest(x, y, i0 = -1) {
  const n = pathN;
  let a, b;
  if (i0 < 0 || n <= 2 * LOST_WIN + 1) { a = 0; b = n; } else { a = i0 - LOST_WIN; b = i0 + LOST_WIN + 1; }
  let j = 0, d = 1e9;
  for (let ii = a; ii < b; ii++) {
    const i = pymod(ii, n), e = (path[3 * i] - x) ** 2 + (path[3 * i + 1] - y) ** 2;
    if (e < d) { j = i; d = e; }
  }
  return j;
}
function nearestCp(x, y) {
  let j = 0, d = 1e9;
  for (let i = 0; i < cps.length; i++) { const e = (cps[i][0] - x) ** 2 + (cps[i][1] - y) ** 2; if (e < d) { j = i; d = e; } }
  return (j + 1) % Math.max(1, cps.length);
}
function chooseG() {
  const u = gp !== null;
  if (u !== useG) {
    useG = u;
    if (!u) for (const c of BOTS) c.cp = nearestCp(c.x, c.y);
    setPath();
  }
}
function setPath(full = false) {
  const n0 = pathN, g = useG ? gp : null;
  if (g) { path = g; pathN = Math.floor(g.length / 3); ptSec = GHOST_EVERY / FPS; }
  else {
    const n = cps.length, b = new Uint8Array(3 * n);
    for (let i = 0; i < n; i++) { const [x, y] = cps[(fin + i) % n]; b[3 * i] = Math.trunc(x); b[3 * i + 1] = Math.trunc(y); }
    path = b; pathN = n; ptSec = goal / 1000 / Math.max(1, n);
  }
  for (const c of CARS) c.pi = nearest(c.x, c.y, full || !n0 ? -1 : Math.floor(c.pi * pathN / n0));
}
function follow(c) {
  const n = pathN;
  let i = c.pi;
  if (!n) return false;
  for (let s = 0; s < 8; s++) {
    const j = (i + 1) % n, x = path[3 * j], y = path[3 * j + 1], dx = c.x - x, dy = c.y - y, d = dx * dx + dy * dy;
    const sx = x - path[3 * i], sy = y - path[3 * i + 1];
    if (d > 1600 || ((sx || sy) && d > 16 && dx * sx + dy * sy <= 0)) break;
    i = j;
  }
  if (i === c.pi) return false;
  c.pi = i;
  return true;
}
function where(c) {
  const n = pathN;
  let p = c.pi;
  if (c.gate === 0 && p > Math.floor(n * 3 / 4)) p -= n;
  else if (c.gate === 3 && p < Math.floor(n / 4)) p += n;
  return c.laps * n + p;
}
function rubber(c, wMe) {
  const gap = (where(c) - wMe) * ptSec;
  let r = -gap / RUBBER_SEC;
  r = r > 0 ? RUBBER_UP * Math.min(1.0, r) : -RUBBER_DOWN * Math.min(1.0, -r);
  c.rb += (1.0 + r - c.rb) * 0.15;
  const j = trackN * NCPU + c.k - 1;
  c.top = useG ? Math.min(PACE_CAP, botPace[j] * c.rb) : botTop[j] * c.rb;
}
function ghostTarget(c) {
  const n = pathN;
  let i = c.pi;
  const v = Math.sqrt(c.vx * c.vx + c.vy * c.vy), L = (8 + 8 * v) ** 2;
  for (let s = 0; s < 10; s++) {
    i = (i + 1) % n;
    if ((path[3 * i] - c.x) ** 2 + (path[3 * i + 1] - c.y) ** 2 >= L) break;
  }
  while (i !== c.pi && !wideLine(c.x, c.y, path[3 * i], path[3 * i + 1])) i = pymod(i - 1, n);
  const x = path[3 * i], y = path[3 * i + 1], j = 3 * pymod(i - 1, n);
  aim(c, x, y, x - path[j], y - path[j + 1]);
}

// ---------------------------------------------------------------- CPU 2 e 3: rifanno un giro registrato
function repSeg(c) {
  const p = c.rp, n = Math.floor(p.length / 3), i = 3 * c.ri, j = c.ri + 1 < n ? i + 3 : 0;
  const x0 = p[i], y0 = p[i + 1], dx = p[j] - x0, dy = p[j + 1] - y0;
  c.ax = x0; c.ay = y0;
  c.ux = dx / GHOST_EVERY; c.uy = dy / GHOST_EVERY;
  const L = Math.sqrt(dx * dx + dy * dy);
  if (L > 0.5) { c.cs = dx / L; c.sn = dy / L; c.h = pymod(Math.atan2(dy, dx) * 8 / Math.PI, 16); }
  const a = 3 * pymod(c.ri - 2, n), b = 3 * pymod(c.ri + 3, n);
  const ex = p[b] - p[a], ey = p[b + 1] - p[a + 1], E = Math.sqrt(ex * ex + ey * ey);
  c.px = c.nx; c.py = c.ny;
  if (E > 2) {
    const nx = -ey / E, ny = ex / E;
    if (nx * c.px + ny * c.py >= 0 || (c.px === 0 && c.py === 0)) { c.nx = nx; c.ny = ny; }
  }
  const st = REP_SIDE[c.k], tx = ix(x0 + c.nx * st), ty = ix(y0 + c.ny * st);
  c.st = tx >= 0 && tx < COLS && ty >= 0 && ty < ROWS && TRACK[ty * COLS + tx] !== 35 ? st : 0.0;
}
function repStep(c) {
  c.rf += 1;
  if (c.rf >= GHOST_EVERY) {
    c.rf = 0;
    c.ri += 1;
    if (c.ri >= Math.floor(c.rp.length / 3)) { c.rp = repLap(c) || c.rp; c.ri = 0; }
    repSeg(c);
  }
  const d = c.st - c.so;
  c.so += d > 0.5 ? 0.5 : d < -0.5 ? -0.5 : d;
  const f = c.rf, w = f / GHOST_EVERY;
  const nx = c.px + (c.nx - c.px) * w, ny = c.py + (c.ny - c.py) * w;
  c.x = c.ax + c.ux * f + nx * c.so;
  c.y = c.ay + c.uy * f + ny * c.so;
  c.vx = c.ux; c.vy = c.uy;
}
function repEnter(c) {
  c.rp = repLap(c);
  if (!c.rp) return false;
  const p = c.rp;
  let j = 0, d = 1e9;
  for (let i = 0; i < Math.floor(p.length / 3); i++) {
    const e = (p[3 * i] - c.x) ** 2 + (p[3 * i + 1] - c.y) ** 2;
    if (e < d) { j = i; d = e; }
  }
  c.ri = j; c.mode = 2; c.rt = 0;
  return true;
}
function repSidePt(c, p, n, j) {
  const a = 3 * pymod(j - 2, n), b = 3 * pymod(j + 3, n), x = p[3 * j], y = p[3 * j + 1];
  const ex = p[b] - p[a], ey = p[b + 1] - p[a + 1], E = Math.sqrt(ex * ex + ey * ey), st = REP_SIDE[c.k];
  if (E > 2) {
    const nx = x - ey / E * st, ny = y + ex / E * st, tx = ix(nx), ty = ix(ny);
    if (tx >= 0 && tx < COLS && ty >= 0 && ty < ROWS && TRACK[ty * COLS + tx] !== 35) return [nx, ny];
  }
  return [x, y];
}
function repBack(c) {
  const p = c.rp, n = Math.floor(p.length / 3);
  let j = c.ri, d = 1e9;
  for (let ii = c.ri - 4; ii < c.ri + 12; ii++) {
    const i = pymod(ii, n), e = (p[3 * i] - c.x) ** 2 + (p[3 * i + 1] - c.y) ** 2;
    if (e < d) { j = i; d = e; }
  }
  c.ri = j;
  const [x, y] = repSidePt(c, p, n, j);
  d = (x - c.x) ** 2 + (y - c.y) ** 2;
  const vr = p[3 * j + 2] / 100, v2 = c.vx * c.vx + c.vy * c.vy;
  c.rt += 1;
  if ((d < 9 && v2 >= 0.64 * vr * vr) || c.rt > FPS * 3) {
    c.mode = 1; c.rf = 0;
    c.tl = c.ox = c.oy = c.z = 0; c.fxf = -1; c.sk = 0.0; c.back = 0;
    c.nx = c.ny = 0.0;
    repSeg(c);
    c.px = c.nx; c.py = c.ny;
    c.so = c.st;
    c.ig = FPS;
    repStep(c);
    return;
  }
  [c.gx, c.gy] = repSidePt(c, p, n, (j + 3) % n);
  const dx = c.gx - c.x, dy = c.gy - c.y, cr = c.cs * dy - c.sn * dx, dt = c.cs * dx + c.sn * dy;
  const L = Math.sqrt(dx * dx + dy * dy) || 1.0;
  const steer = dt < 0 ? (cr < 0 ? -1.0 : 1.0) : Math.max(-1.0, Math.min(1.0, cr / L * 2.0));
  const vt = vr * 1.1 + 0.2, brake = dt < 0.17 * L && v2 > 1.0;
  step(c, steer, v2 < vt * vt && !brake, brake);
}

function aiControls(c, decide) {
  const dx = c.gx - c.x, dy = c.gy - c.y, cr = c.cs * dy - c.sn * dx, dt = c.cs * dx + c.sn * dy;
  const L = Math.sqrt(dx * dx + dy * dy) || 1.0, bigE = dt < 0.17 * L;
  let steer = dt < 0 ? (cr < 0 ? -1.0 : 1.0) : Math.max(-1.0, Math.min(1.0, cr / L * 2.0));
  if (Math.abs(steer) < 0.1) steer = 0.0;   // sterzo progressivo come il giocatore (prima: scatti CPU_LEVELS del PyGamer)
  if (c.back) {
    c.back -= 1;
    if (c.tries >= 2) return [c.tries % 2 ? 1.0 : -1.0, false, true];
    return [-steer, false, true];
  }
  const v2 = c.vx * c.vx + c.vy * c.vy;
  c.stuck = v2 < 0.04 ? c.stuck + 1 : 0;
  c.idle += 1;
  if (c.stuck > 40 || c.idle > FPS * 5) {
    c.stuck = c.idle = 0;
    c.tries += 1;
    c.back = 25 + 15 * Math.min(c.tries, 3);
    if (c.tries >= 2) aiRescue(c);
  }
  if (decide) {
    if (useG) {
      let m = 255;
      for (let j = 1; j <= GHOST_LOOK; j++) m = Math.min(m, path[3 * ((c.pi + j) % pathN) + 2]);
      c.vt = m / 100 * c.top;
    } else {
      const n = cps.length;
      let t = 0.0;
      for (let j = 0; j < LOOK; j++) t += n ? cps[(c.cp + j) % n][2] : 0;
      c.vt = MAX_SPEED * c.top * Math.max(0.35, 1.0 - t * (rally ? BRAKE_K_RALLY : BRAKE_K) / AI_SKILL);
    }
  }
  const v = c.vt;
  if (useG) {
    const v2b = (v + 0.12) * (v + 0.12);
    const brake = (v2 > v2b && v2 > 0.5) || (bigE && v2 > 1.0);
    return [steer, v2 < v * v && !brake, brake];
  }
  const brake = bigE && v2 > 1.0;
  return [steer, v2 < v * v && !brake, brake];
}

// ================================================================ giro valido e cronometri
function lapCheck(c, k) {
  const n = cps.length;
  if (c.gate < 3 && n) {
    const [x, y] = cps[(fin + Math.floor(n * (c.gate + 1) / 4)) % n];
    if ((x - c.x) ** 2 + (y - c.y) ** 2 < GATE_R * GATE_R) c.gate += 1;
  }
  const tx = ix(c.x), ty = ix(c.y);
  let f = false;
  if (tx >= 0 && tx < COLS && ty >= 0 && ty < ROWS) { const t = TRACK[ty * COLS + tx]; f = t === 70 || t === 102; }
  if (f && !c.onf) {
    const now = ticks();
    if (c.gate === 3) {
      const lap = now - c.t0;
      c.laps += 1;
      if (c.laps >= LAPS && win < 0) win = k;
      raceLap(k, lap);
      const i = trackN * NCAR + k;
      if (!best[i] || lap < best[i]) {
        if (best[i]) facce.metti(k, F_RIDE);
        best[i] = lap;
      }
      if (k < 2) {
        const r = lapAdd(k, lap, k ? rec1 : rec, k ? rec1N : recN);
        if (!k && r === 0 && gpK === 0) gpSet(GS[0], 0);
      }
      const j = trackN * NCPU + k - 1;
      if (k && !useG && (!cpuBest[j] || lap < cpuBest[j])) cpuBest[j] = lap;
      drawTimes();
      if (k) {
        const e = CPU_EDGE[k - 1];
        const g = best[trackN * NCAR] * e || goal * e / CPU_EDGE[1];
        const f2 = (lap / g) ** 0.8;
        if (useG) botPace[j] = Math.max(0.9, Math.min(BOT_PACE_MAX, botPace[j] * f2));
        else botTop[j] = Math.max(0.6, Math.min(BOT_TOP_MAX, botTop[j] * f2));
      }
    }
    c.t0 = now;
    c.gate = 0;
    if (!k) recReset();
    else {
      if (k === 1) rec1N = rec1T = 0;
      chooseG();
    }
  }
  c.onf = f;
}

// ================================================================ omini e cani (pedoni.py)
const pedoni = (() => {
  const FIG_MAX = 3, FIG_EVERY = 1.0, DOG_CHANCE = 0.65;
  const WALK_V = [0.22, 0.30], FLEE_V = [0.55, 0.80], FLEE_R = [26, 36], HIT_SLOW = [0.45, 0.65];
  const FLY_CHANCE = 0.5, FLY_PUSH = 1.4, FLY_DRAG = 0.93, FS = 7;
  const VESTITI = [[0x603818, 0xF08020, 0x2060E0, 0x181818], [0xE8C860, 0x30B0B0, 0x303030, 0x804020],
    [0x181818, 0xE03080, 0x707070, 0xF8F8F8], [0xA04020, 0x8040D0, 0x4E6A20, 0x181818],
    [0x603818, 0xF8F8F8, 0xA03030, 0x181818], [0xC0C0C0, 0x206020, 0x805020, 0x404040]];
  const PELI = [[0x8B5A2B, 0x5A3418], [0xE8E4DC, 0x9A948A], [0x2A2A2A, 0x101010],
    [0xD2B48C, 0x8B6B4A], [0x909090, 0x505050], [0xF0F0F0, 0x302820]];
  const ANIMS = [
    ["..hh... ..hh... ..hh... ..hh...", "..pp... ..pp... ..pp... ..pp...", ".cccc.. .cccc.. .cccc.. .cccc..",
     ".pccp.. .cccp.. .pccp.. .cccp..", "..bb... ..bb... ..bb... ..bb...", ".b..b.. ..bb... .b..b.. ..bb...",
     "s....s. ..ss... .s..s.. ..ss..."],
    ["p.hh.p. .phhp.. p.hh.p. .phhp..", "c.pp.c. .cppc.. c.pp.c. .cppc..", ".cccc.. .cccc.. .cccc.. .cccc..",
     "..cc... ..cc... ..cc... ..cc...", "..bb... ..bb... ..bb... ..bb...", ".b..b.. ..bb... .b...b. ..b.b..",
     "s....s. ..s.s.. s.....s .s...s."],
    [".r.hh.. ....... ....... .......", "..rpp.r .r...r. ..r.r.. ...r...", ".cccc.. ...r... .rdrrd. .rdodr.",
     ".pccp.. hpccbbs rhpcbbr rdrddrr", "..bb.r. .pcc.bs .rdddr. .rdddr.", ".b..b.. ..r.r.. ..r.r.. ..r.r..",
     "s...s.. ....... ....... ......."],
    ["....... ....... ....... .......", "n....mn n....mn n....mn n....mn", ".n...mm .n...mm .n...mm .n...mm",
     ".mmmmmk .mmmmmk .mmmmmk .mmmmmk", ".mnmm.. .mnmm.. .mnmm.. .mnmm..", ".m..m.. ..mm... .m..m.. ..mm...",
     "n....n. ..nn... .n..n.. ..nn..."],
    ["....... ....... ....... .......", "....... ....... ....... .......", ".....mn .....mn .....mn .....mn",
     ".mmmmmk .mmmmmk .mmmmmk .mmmmmk", "nmnmmm. nmnmm.. nmnmmm. nmnmm..", "m.....m ..mm... m.....m ..m.m..",
     "....... ..n.n.. ....... .n...n."],
    [".r..... ....... ....... .......", "n..r.mn .r...r. ..r.r.. ...r...", ".n...mm ....... .rdrrd. .rdodr.",
     ".mmmmmk .mmmmmn rmmmnmr rdrmdrr", ".mnmm.r nmnmmk. .rdddr. .rdddr.", ".m..m.. .m.m.r. ..r.r.. ..r.r..",
     "n...n.. ....... ....... ......."],
    [".......", ".......", "..r....", "..rdo..", ".rorrd.", "..drr..", "......."]];
  const FIG_PAL = [0x000000, 0xF0B080, 0x603818, 0xF08020, 0x2060E0, 0x181818, 0x8B5A2B, 0x5A3418,
    0x181818, 0xC00000, 0x700000, 0xF07890];
  const FIG_COL = { p: 1, h: 2, c: 3, b: 4, s: 5, m: 6, n: 7, k: 8, r: 9, d: 10, o: 11 };
  const SW = FS * 25, sheet = new Uint8Array(SW * FS);
  let nf = 0;
  for (const an of ANIMS) {
    const rows = an.map(r => r.split(" "));
    for (let f = 0; f < rows[0].length; f++) {
      for (let y = 0; y < FS; y++) for (let x = 0; x < FS; x++) sheet[y * SW + nf * FS + x] = FIG_COL[rows[y][f][x]] || 0;
      nf++;
    }
  }
  const WALK = 0, FLEE = 1, HIT = 2, FLY = 3;
  const figs = [];
  for (let i = 0; i < FIG_MAX; i++)
    figs.push({ pal: palABGR(FIG_PAL, true), on: false, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, dog: 0, state: 0, t: 0, life: 0, out: false, frame: 0, flip: false });
  let timer = 0;
  const isWall = (x, y) => tileAt(x, y) === 35;
  function borderPoint() {
    for (let i = 0; i < 12; i++) {
      const side = Math.floor(Math.random() * 4), t = 6 + Math.floor(Math.random() * ((side < 2 ? 154 : 122) - 6));
      const [x, y] = [[t, 3], [t, 124], [3, t], [156, t]][side];
      if (!isWall(x, y)) return [x, y];
    }
    return null;
  }
  function spawn() {
    const f = figs.find(g => !g.on);
    if (!f) return false;
    const p = borderPoint();
    if (!p || !cps.length || (p[0] - me.x) ** 2 + (p[1] - me.y) ** 2 < 40 * 40) return false;
    f.x = p[0]; f.y = p[1];
    f.dog = Math.random() < DOG_CHANCE ? 1 : 0;
    if (f.dog) { const c = choice(PELI); f.pal[6] = abgr(c[0]); f.pal[7] = abgr(c[1]); }
    else { const c = choice(VESTITI); for (let i = 0; i < 4; i++) f.pal[2 + i] = abgr(c[i]); }
    const [x, y] = choice(cps);
    f.tx = x; f.ty = y;
    f.state = WALK; f.t = 0; f.life = 0; f.out = false; f.on = true; f.flip = false; f.frame = f.dog * 12;
    return true;
  }
  function splat(x, y, r) {
    for (let i = 0; i < r * r * 3; i++) {
      const a = Math.random() * 6.283, k = Math.random() * r * (i % 6 === 0 ? 2 : 1);
      const px = Math.trunc(x + Math.cos(a) * k), py = Math.trunc(y + Math.sin(a) * k);
      if (px > 0 && px < 159 && py > 0 && py < 127) skidSet(px, py, Math.random() < 0.65 ? 2 : 3);
    }
  }
  function figHit(f, c) {
    hit(f.dog, c);
    const k = HIT_SLOW[f.dog];
    c.vx *= k; c.vy *= k;
    f.t = 0;
    if (Math.random() < FLY_CHANCE) { f.state = FLY; f.vx = c.vx * FLY_PUSH; f.vy = c.vy * FLY_PUSH; splat(f.x, f.y, 2); }
    else { f.state = HIT; splat(f.x, f.y, 4); }
  }
  function figUpdate(f) {
    if (!f.on) return;
    f.t += 1;
    let frm;
    if (f.state === HIT) {
      if (f.t >= 20) { f.on = false; return; }
      frm = f.dog * 12 + 8 + Math.floor(f.t / 5);
    } else if (f.state === FLY) {
      f.vx *= FLY_DRAG; f.vy *= FLY_DRAG;
      const nx = f.x + f.vx, ny = f.y + f.vy;
      if (isWall(nx, ny)) { splat(nx, ny, 3); f.on = false; return; }
      if (f.vx * f.vx + f.vy * f.vy < 0.02) { splat(f.x, f.y, 3); f.on = false; return; }
      f.x = nx; f.y = ny;
      if (f.t % 3 === 0) splat(f.x, f.y, 1);
      frm = 24;
    } else {
      let c = null, dd = 1e9;
      for (const o of CARS) {
        const e = (o.x - f.x) ** 2 + (o.y - f.y) ** 2;
        if (e < 20 && !o.frz && o.vx * o.vx + o.vy * o.vy > 0.16) { figHit(f, o); return; }
        if (e < dd) { c = o; dd = e; }
      }
      let dx = f.x - c.x, dy = f.y - c.y;
      const r = FLEE_R[f.dog];
      if (dd < r * r) f.state = FLEE;
      else if (dd > r * r * 2.25) f.state = WALK;
      let v;
      if (f.state === FLEE) v = FLEE_V[f.dog];
      else {
        v = WALK_V[f.dog];
        dx = f.tx - f.x; dy = f.ty - f.y;
        if (dx * dx + dy * dy < 9) {
          if (f.out) { f.on = false; return; }
          f.out = true;
          [f.tx, f.ty] = borderPoint() || [f.x, f.y];
        }
      }
      const n = Math.sqrt(dx * dx + dy * dy) || 1.0, vx = dx / n * v, vy = dy / n * v;
      if (!isWall(f.x + vx, f.y + vy)) { f.x += vx; f.y += vy; }
      else if (!isWall(f.x + vx, f.y)) f.x += vx;
      else if (!isWall(f.x, f.y + vy)) f.y += vy;
      f.life += 1;
      if (f.life === FPS * 30) { f.out = true; [f.tx, f.ty] = borderPoint() || [f.x, f.y]; }
      else if (f.life > FPS * 50) { f.on = false; return; }
      if (Math.abs(vx) > 0.05) f.flip = vx < 0;
      frm = f.state === FLEE ? f.dog * 12 + 4 + Math.floor(f.t / 3) % 4 : f.dog * 12 + Math.floor(f.t / 5) % 4;
    }
    f.frame = frm;
  }
  return {
    reset() { for (const f of figs) f.on = false; timer = FPS * 4; },
    update() {
      for (const f of figs) figUpdate(f);
      timer -= 1;
      if (timer <= 0) timer = spawn() ? Math.trunc(goal / 1000 * FPS * FIG_EVERY * (0.6 + 0.8 * Math.random())) : FPS;
    },
    draw() {
      for (const f of figs) if (f.on) blit(sheet, SW, f.frame, FS, FS, f.pal, Math.trunc(f.x) - (FS >> 1), Math.trunc(f.y) - (FS >> 1), f.flip);
    },
  };
})();

// ================================================================ decorazioni (decori.py)
const decori = (() => {
  const FLAG_EVERY = 9, CROWD_EVERY = 7, GENTE_EVERY = 6;
  const COLORI = [0x000000, 0x181818, 0x404048, 0x686870, 0xA8A8A8, 0xF8F8F8, 0xE02020, 0xF8D000,
    0x1E5A1E, 0xF0B080, 0x2060E0, 0x30C040, 0x603818, 0x30A030, 0xF8F8F8, 0xE02020];
  const LETTERE = ".kdGlwRYopBVhabc";
  const BANDIERE = [[0x30A030, 0xF8F8F8, 0xE02020], [0xE02020, 0xF8D000, 0xE02020], [0x2060E0, 0xF8F8F8, 0x2060E0]];
  const RALLY_COL = [[2, 0x5A3A1A], [3, 0x8A5A2A], [4, 0xC89058], [8, 0x3E5218], [13, 0xD8B048], [14, 0xF8F8F8], [15, 0xF07000]];
  const STACC_O = ["d... .... ..d. d...", "dlll llll lldl d...", "oooo oooo oooo o..."];
  const STACC_V = ["dd lo lo dd", "lo lo lo ..", "lo lo dd ..", "lo lo lo .."];
  const STACC_SEQ = [0, 1, 2, 1, 1, 0, 2, 0, 1, 1, 2, 0, 1];
  const FIENO = ["lYaaah", "YaaYah", "aaYaah", "aYaaah", "hhhhhd", "oooooo"];
  const BANDIERA = ["wk...... wk......", "laabbcc. laa.....", "laabbccc laabb.cc", "laabbccc laabbccc",
    "laabbccc laabbccc", "l..bbcc. laa.bccc", "l....... l....cc.", "l....... l.......", "l....... l.......",
    "l....... l.......", "loo..... loo....."];
  const PONTE = ["kkkk kkkk kkkk kkkk", "llll llll llll llll", "llll llll llll llll", "kkkk kkkk kkkk kkkk",
    "GlGG RRRR RRRR GlGG", "GlGG YkYk kkYk GlGG", "GlGG YkkY YkYY GlGG", "GlGG RRRR RRRR GlGG",
    "GlGG dddd dddd GlGG", "GlGG .... .... GlGG", "GlGG .... .... GlGG", "GlGG .... .... GlGG",
    "oooo .... .... oooo"];
  const GENTE = ["... p.p ... ...   ... ... p.p ...   ... ... ... p.p",
    ".h. php .h. .h.   .k. .k. pkp .k.   .l. .l. .l. plp", ".p. RpR .p. .p.   .p. .p. BpB .p.   .p. .p. .p. YpY",
    "RRR RRR RRR RRR   BBB BBB BBB BBB   YYY YYY YYY YYY", "pRp .R. pRp pRp   pBp pBp .B. pBp   pYp pYp pYp .Y.",
    ".d. .d. .d. .d.   .d. .d. .d. .d.   .d. .d. .d. .d.", "d.d .d. d.d .d.   .d. d.d .d. d.d   d.d .d. d.d .d.",
    "ooo ooo ooo ooo   ooo ooo ooo ooo   ooo ooo ooo ooo"];
  const TW = 17, TH = 11, MAGLIE = [6, 7, 10, 5, 11];
  const PISTE_D = {
    "FORCINA": [["P", 0, 54, 11], ["P", 116, 54, 11], ["T", 70, 88, "S"], ["T", 147, 30, "S"],
      ["T", 2, 81, "D"], ["T", 2, 30, "D"], ["T", 147, 81, "S"], ["T", 30, 2, "G"],
      ["B", 76, 72, 2], ["B", 112, 3, 1], ["B", 122, 104, 0], ["B", 122, 13, 1],
      ["G", 2, 48, 1, 24], ["G", 153, 48, 1, 24], ["G", 84, 86, 1, 16]],
    "ONDE": [["P", 0, 50, 11], ["P", 112, 50, 12], ["T", 92, 54, "G"], ["T", 147, 81, "S"],
      ["T", 64, 62, "G"], ["T", 2, 81, "D"], ["B", 100, 112, 1], ["B", 30, 114, 0],
      ["B", 122, 106, 1], ["B", 122, 2, 2], ["B", 4, 30, 0], ["G", 43, 118, 0, 24], ["G", 87, 41, 1, 28]],
    "CURVE HD": [["P", 0, 38, 13], ["P", 116, 32, 11], ["T", 82, 37, "U"], ["T", 76, 72, "D"],
      ["T", 147, 81, "S"], ["T", 60, 37, "U"], ["T", 56, 68, "S"], ["T", 10, 78, "D"],
      ["B", 44, 52, 0], ["B", 100, 36, 0], ["B", 138, 74, 1], ["B", 30, 4, 2], ["B", 39, 2, 1],
      ["G", 2, 58, 1, 28], ["G", 30, 118, 0, 23]],
    "SERPENTE": [["R"], ["S", 2, 51, 1, 7], ["S", 155, 82, 1, 4], ["S", 114, 122, 0, 4],
      ["S", 61, 100, 0, 6], ["H", 30, 120, 1], ["T", 32, 52, "S"], ["T", 48, 38, "U"],
      ["T", 122, 55, "D"], ["T", 59, 88, "G"], ["T", 2, 80, "D"], ["B", 110, 20, 1],
      ["B", 30, 108, 0], ["G", 96, 20, 1, 6], ["G", 3, 30, 1, 12], ["G", 151, 78, 1, 12]],
    "CROCE": [["R"], ["S", 56, 2, 0, 5], ["S", 2, 44, 1, 10], ["S", 154, 44, 1, 10],
      ["S", 50, 122, 0, 4], ["S", 92, 122, 0, 4], ["T", 32, 4, "D"], ["T", 40, 58, "U"],
      ["T", 117, 4, "S"], ["T", 103, 58, "U"], ["T", 32, 107, "D"], ["T", 117, 107, "S"],
      ["B", 75, 40, 1], ["B", 75, 76, 0], ["G", 64, 82, 1, 8]],
    "ELLE": [["R"], ["S", 2, 40, 1, 13], ["S", 30, 2, 0, 10], ["S", 155, 58, 1, 10], ["H", 60, 74, 1],
      ["H", 53, 81, 3], ["T", 82, 6, "S"], ["T", 86, 26, "S"], ["T", 98, 41, "G"],
      ["T", 120, 43, "G"], ["T", 140, 45, "G"], ["B", 104, 24, 0], ["B", 122, 18, 1],
      ["G", 110, 9, 0, 17], ["G", 100, 4, 1, 16], ["G", 96, 82, 0, 7]],
  };
  function sheet(art, w, h) {
    const rows = art.map(r => r.trim().split(/\s+/)), n = rows[0].length, b = new Uint8Array(w * n * h);
    for (let f = 0; f < n; f++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) b[y * w * n + f * w + x] = Math.max(0, LETTERE.indexOf(rows[y][f][x]));
    return { b, sw: w * n, w, h };
  }
  function makePal(abc, cambia = []) {
    const c = COLORI.slice();
    if (abc) { c[13] = abc[0]; c[14] = abc[1]; c[15] = abc[2]; }
    for (const [i, v] of cambia) c[i] = v;
    return palABGR(c, true);
  }
  function makeCrowd() {
    const hor = new Uint8Array(TW * 8 * TH), ver = new Uint8Array(TH * 8 * TW), a = new Uint8Array(TW * TH);
    for (let f = 0; f < 4; f++) {
      for (let x = 0; x < TW; x++) {
        a[x] = a[TW + x] = Math.floor(x / 3) % 2 === 0 ? 15 : 14;
        a[2 * TW + x] = 1;
        for (let y = 3; y < TH - 2; y++) a[y * TW + x] = y % 3 === 2 ? 4 : 2;
        a[(TH - 2) * TW + x] = 3;
        a[(TH - 1) * TW + x] = 8;
      }
      for (let y = 2; y < TH - 1; y++) a[y * TW] = a[y * TW + TW - 1] = 3;
      for (let t = 0; t < Math.floor((TH - 5) / 3); t++) {
        const y = 3 + t * 3;
        for (let i = 0; i < Math.floor((TW - 2) / 3); i++) {
          const x = 2 + i * 3 + (t % 2), m = MAGLIE[(i * 3 + t * 2) % 5];
          if (Math.floor(i / 2) % 4 === f) {
            a[(y - 1) * TW + x] = 9;
            a[y * TW + x] = a[(y + 1) * TW + x] = m;
            a[(y - 1) * TW + x - 1] = a[(y - 1) * TW + x + 1] = 9;
          } else {
            a[y * TW + x] = 9;
            a[(y + 1) * TW + x] = m;
            if ((i + t + f) % 5 === 0) a[(y - 1) * TW + x + 1] = 9;
          }
        }
      }
      for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
        const c = a[y * TW + x];
        hor[y * TW * 8 + f * TW + x] = c;
        hor[(TH - 1 - y) * TW * 8 + (f + 4) * TW + TW - 1 - x] = c;
        ver[x * TH * 8 + f * TH + y] = c;
        ver[(TW - 1 - x) * TH * 8 + (f + 4) * TH + TH - 1 - y] = c;
      }
    }
    return [{ b: hor, sw: TW * 8, w: TW, h: TH }, { b: ver, sw: TH * 8, w: TH, h: TW }];
  }
  const flagS = sheet(BANDIERA, 8, 11), soS = sheet(STACC_O, 4, 3), svS = sheet(STACC_V, 2, 4), hayS = sheet(FIENO, 6, 6);
  const bridgeS = sheet(PONTE, 4, 13), genteS = sheet(GENTE, 3, 8), [horS, verS] = makeCrowd();
  const pal = makePal(), rpal = makePal(null, RALLY_COL), flagPals = BANDIERE.map(b => makePal(b));
  // un "TileGrid": foglio s, palette, x, y, larghezza e altezza in pezzi, pezzi (fotogrammi)
  const grid = (s, p, x, y, w = 1, h = 1) => ({ s, p, x, y, w, h, t: new Array(w * h).fill(0) });
  let ground = [], over = [], flags = [], crowds = [], gente = [], timer = 0;
  function drawGrid(g) {
    for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++)
      blit(g.s.b, g.s.sw, g.t[j * g.w + i], g.s.w, g.s.h, g.p, g.x + i * g.s.w, g.y + j * g.s.h);
  }
  return {
    solid(name) {
      const boxes = [];
      for (const d of PISTE_D[name] || []) {
        if (d[0] === "T") boxes.push("DS".includes(d[3]) ? [d[1], d[2], TH - 1, TW] : [d[1], d[2], TW, TH - 1]);
        else if (d[0] === "P") { boxes.push([d[1], d[2] + 9, 4, 4]); boxes.push([d[1] + (d[3] - 1) * 4, d[2] + 9, 4, 4]); }
        else if (d[0] === "B") boxes.push([d[1], d[2] + 9, 1, 2]);
        else if (d[0] === "S") { const n = d[4] * 4 - 3; boxes.push(d[3] ? [d[1], d[2], 1, n] : [d[1], d[2], n, 2]); }
        else if (d[0] === "H") boxes.push([d[1], d[2], d[3] * 6 - 1, 5]);
      }
      for (const [x, y, w, h] of boxes) {
        const x0 = x >> 1, y0 = y >> 1, x1 = Math.min(COLS - 1, (x + w - 1) >> 1), y1 = Math.min(ROWS - 1, (y + h - 1) >> 1);
        for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) TRACK[ty * COLS + tx] = 35;
      }
    },
    load(name) {
      ground = []; over = []; flags = []; crowds = []; gente = [];
      let p = pal;
      for (const d of PISTE_D[name] || []) {
        if (d[0] === "R") p = rpal;
        else if (d[0] === "S") {
          const n = d[4], v = d[3], g = grid(v ? svS : soS, p, d[1], d[2], v ? 1 : n, v ? n : 1);
          for (let i = 1; i < n - 1; i++) g.t[i] = STACC_SEQ[(i + d[1] + d[2]) % STACC_SEQ.length];
          g.t[n - 1] = 3;
          ground.push(g);
        } else if (d[0] === "H") ground.push(grid(hayS, p, d[1], d[2], d[3], 1));
        else if (d[0] === "P") {
          const n = d[3], g = grid(bridgeS, pal, d[1], d[2], n, 1);
          for (let i = 0; i < n; i++) g.t[i] = i === 0 ? 0 : i === n - 1 ? 3 : 1 + i % 2;
          over.push(g);
        } else if (d[0] === "T") {
          const v = "DS".includes(d[3]), g = grid(v ? verS : horS, p, d[1], d[2]);
          g.t[0] = "SU".includes(d[3]) ? 4 : 0;
          ground.push(g); crowds.push(g);
        } else if (d[0] === "G") {
          const g = grid(genteS, p, d[1], d[2]), k = gente.length;
          g.t[0] = k % 3 * 4 + k % 4;
          ground.push(g);
          gente.push([g, d[1], d[2], d[3], d[4], k * 3 % d[4], 1]);
        } else {
          const g = grid(flagS, flagPals[d[3]], d[1], d[2]);
          g.t[0] = flags.length % 2;
          over.push(g); flags.push(g);   // disegnata sopra le auto: si urta solo la base, il resto ci passa davanti
        }
      }
    },
    update() {
      timer += 1;
      for (let i = timer % FLAG_EVERY; i < flags.length; i += FLAG_EVERY) flags[i].t[0] = 1 - flags[i].t[0];
      for (let i = timer % CROWD_EVERY; i < crowds.length; i += CROWD_EVERY) { const g = crowds[i]; g.t[0] = Math.floor(g.t[0] / 4) * 4 + (g.t[0] + 1) % 4; }
      for (let i = timer % GENTE_EVERY; i < gente.length; i += GENTE_EVERY) {
        const q = gente[i], g = q[0];
        g.t[0] = Math.floor(g.t[0] / 4) * 4 + (g.t[0] + 1) % 4;
        q[5] += q[6];
        if (q[5] <= 0 || q[5] >= q[4]) q[6] = -q[6];
        if (q[3]) g.y = q[2] + q[5]; else g.x = q[1] + q[5];
      }
    },
    drawGround() { for (const g of ground) drawGrid(g); },
    drawOver() { for (const g of over) drawGrid(g); },
  };
})();

// ================================================================ facce dei piloti (facce.py)
const F_DEFAULT = 0, F_GUARDA = 1, F_RIDE = 2, F_PIANGE = 3;
const facce = (() => {
  const DURA = 3000, MS = [[180, 180, 180, 180], [300, 700, 300, 700], [130, 130, 130, 130], [180, 180, 180, 180]];
  const PASSO = 33, VAR = 8, BORDO = [0xE82020, 0x2068F0, 0x20B040, 0xE8C000];
  const FACE = ASSETS.facce.map(a => ({ b: b64(a.data), pal: palABGR(a.pal, false) }));
  const anim = [0, 0, 0, 0], fot = [0, 0, 0, 0], tFot = [0, 0, 0, 0], resta = [0, 0, 0, 0], vel = [PASSO, PASSO, PASSO, PASSO];
  let turno = 0, bigOn = false;
  const pos = (k, n) => [k % 2 === 0 ? 0 : W - n, k < 2 ? 0 : H - n];
  function parti(k, a) {
    anim[k] = a;
    fot[k] = randint(0, 3);
    tFot[k] = randint(0, MS[a][fot[k]]);
    vel[k] = Math.floor(PASSO * (100 + randint(-VAR, VAR)) / 100);
  }
  function tutte(a, b, w = -1) {
    for (let k = 0; k < NCAR; k++) { parti(k, w < 0 ? a : k === w ? F_RIDE : F_PIANGE); resta[k] = -1; }
    bigOn = b;
  }
  return {
    reset() { tutte(F_DEFAULT, false); for (let k = 0; k < NCAR; k++) resta[k] = 0; },
    partenza() { tutte(F_GUARDA, true); },
    pausa() { tutte(F_DEFAULT, true); },
    fine(w) { tutte(F_DEFAULT, true, w); },
    metti(k, a, fissa = false) {
      if (!fissa && (resta[k] < 0 || (resta[k] && a < anim[k]))) return;
      if (a !== anim[k]) parti(k, a);
      resta[k] = fissa ? -1 : DURA;
    },
    libera: k => anim[k] === F_DEFAULT,
    update() {
      let pronta = -1;
      for (let i = 0; i < NCAR; i++) {
        const k = (turno + i) % NCAR;
        if (resta[k] > 0) {
          resta[k] -= PASSO;
          if (resta[k] <= 0) {
            resta[k] = 1;
            if (pronta < 0) { resta[k] = 0; parti(k, F_DEFAULT); pronta = k; }
            continue;
          }
        }
        if (k && anim[k] === F_DEFAULT && resta[k] === 0) continue;
        tFot[k] += vel[k];
        if (tFot[k] >= MS[anim[k]][fot[k]] && pronta < 0) {
          tFot[k] -= MS[anim[k]][fot[k]];
          fot[k] = (fot[k] + 1) % 4;
          pronta = k;
        }
      }
      if (pronta >= 0) turno = (pronta + 1) % NCAR;
    },
    draw() {
      const sc = bigOn ? 2 : 1, n = 30 * sc;
      for (let k = 0; k < NCAR; k++) {
        const F = FACE[PILOTI[k] - 1], [x, y] = pos(k, n);
        blit(F.b, 480, anim[k] * 4 + fot[k], 30, 30, F.pal, x, y, false, sc);
        const c = abgr(BORDO[k]);
        for (let i = 0; i < n; i++) for (const j of [0, 1, n - 2, n - 1]) { PX[(y + j) * W + x + i] = c; PX[(y + i) * W + x + j] = c; }
      }
    },
  };
})();

// ================================================================ suono (Web Audio, come synthio)
const VOLUME = 0.6, VOL_ME = 0.40, VOL_BOT = 0.22, VOL_SKID = 0.45, VOL_THUD = 0.9, RALLY_CUT = 700;
// Musichetta 8 bit di sottofondo, originale e generata dal gioco: onda quadra per la melodia, triangolo per il
// basso, rumore corto per il ritmo. Giro di 8 battute su La minore - Fa - Do - Sol, melodia scelta una volta
// sola da un generatore a seme fisso (sempre la stessa). Volume basso, sotto il motore. Tasto ♪ per spegnerla.
const MUSIC_VOL = 0.15, MUSIC_BPM = 112;
const musica = (() => {
  let ac = null, out = null, on = true, next = 0, step = 0, timer = null, noise = null;
  try { on = localStorage.getItem("tr_musica") !== "0"; } catch (e) {}
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const CH = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];   // Am F C G (note MIDI)
  const SCALE = [57, 60, 62, 64, 67, 69, 72, 74, 76];                      // La minore pentatonica
  const ORD = [0, 1, 2, 3, 0, 1, 3, 3];                                     // 8 battute
  const MEL = [];                                                           // 8 battute x 8 crome
  for (let b = 0; b < 8; b++) {
    const ch = CH[ORD[b]];
    let cur = SCALE.indexOf(ch[0] + 12) >= 0 ? SCALE.indexOf(ch[0] + 12) : 3;
    for (let i = 0; i < 8; i++) {
      if (i % 2 === 0 || rnd() < 0.5) {
        if (i === 0) cur = Math.max(0, SCALE.findIndex(n => n % 12 === ch[0] % 12 && n >= 60));
        else cur = Math.max(0, Math.min(SCALE.length - 1, cur + Math.floor(rnd() * 5) - 2));
        MEL.push(rnd() < 0.15 && i ? -1 : SCALE[cur]);
      } else MEL.push(-1);
    }
  }
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  function note(type, m, t, dur, vol) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = hz(m);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.setValueAtTime(vol, t + dur * 0.6); g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
  }
  function hat(t, vol) {
    const src = ac.createBufferSource(), g = ac.createGain(), hp = ac.createBiquadFilter();
    src.buffer = noise; hp.type = "highpass"; hp.frequency.value = 6000;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    src.connect(hp); hp.connect(g); g.connect(out); src.start(t); src.stop(t + 0.05);
  }
  function pump() {                   // prepara le note dei prossimi 0,4 s (come un sequencer)
    if (!ac || !on || ac.state !== "running") return;
    const e = 60 / MUSIC_BPM / 2;     // una croma
    if (next < ac.currentTime) next = ac.currentTime + 0.05;
    while (next < ac.currentTime + 0.4) {
      const b = Math.floor(step / 8) % 8, i = step % 8, ch = CH[ORD[b]], m = MEL[b * 8 + i];
      if (m > 0) note("square", m, next, e * 0.9, 0.5);
      note("triangle", ch[0] - 12 + (i % 4 === 2 ? 12 : 0), next, e * 0.95, 0.8);
      if (i % 2 === 1) hat(next, 0.25);
      next += e; step = (step + 1) % 64;
    }
  }
  return {
    init(ctx, dest) {
      ac = ctx; out = ac.createGain(); out.gain.value = on ? MUSIC_VOL : 0; out.connect(dest);
      noise = ac.createBuffer(1, 2048, ac.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      timer = setInterval(pump, 100); pump();
    },
    get on() { return on; },
    toggle() {
      on = !on;
      try { localStorage.setItem("tr_musica", on ? "1" : "0"); } catch (e) {}
      if (out) out.gain.setTargetAtTime(on ? MUSIC_VOL : 0, ac.currentTime, 0.05);
      return on;
    },
  };
})();

const sound = (() => {
  let ac = null, nMe, nBot, nSk, master, wn, sndRally = -1;
  const SR = 11025;
  function setFreq(n, f) { n.src.playbackRate.setTargetAtTime(Math.max(0.001, f * n.len / SR), ac.currentTime, 0.02); }
  function setAmp(n, a) { n.g.gain.setTargetAtTime(a, ac.currentTime, 0.03); }
  function setFilter(n, hz) { n.lp.frequency.setValueAtTime(hz || 20000, ac.currentTime); }
  function voice(samples, freq) {   // una "nota" di synthio: forma d'onda ripetuta, frequenza e volume
    const buf = ac.createBuffer(1, samples.length, SR);
    buf.getChannelData(0).set(samples.map(s => s / 32768));
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 20000; lp.Q.value = 0.8;
    const g = ac.createGain(); g.gain.value = 0;
    src.connect(lp); lp.connect(g); g.connect(master);
    src.start();
    const n = { src, lp, g, len: samples.length };
    setFreq(n, freq);
    return n;
  }
  return {
    start() {                         // il browser lascia partire l'audio solo dopo un tocco
      if (ac) { if (ac.state === "suspended") ac.resume(); return; }
      try {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        master = ac.createGain(); master.gain.value = 0.9; master.connect(ac.destination);
        const w1 = Array.from({ length: 64 }, (_, i) => i < 20 ? 12000 : i < 44 ? -9000 : 4000);
        const w2 = Array.from({ length: 64 }, (_, i) => i < 30 ? 11000 : -11000);
        wn = Array.from({ length: 256 }, () => randint(-20000, 20000));
        nMe = voice(w1, 60); nBot = voice(w2, 70); nSk = voice(wn, 40);
        musica.init(ac, master);
      } catch (e) { ac = null; }
    },
    update() {
      if (!ac) return;
      if (sndRally !== rally) {
        sndRally = rally;
        setFilter(nMe, rally ? RALLY_CUT : 0); setFilter(nBot, rally ? RALLY_CUT : 0); setFilter(nSk, rally ? RALLY_CUT * 2 : 0);
      }
      const vm = Math.sqrt(me.vx * me.vx + me.vy * me.vy) / MAX_SPEED;
      setFreq(nMe, 55 + 110 * Math.min(1.6, vm));
      setAmp(nMe, VOLUME * VOL_ME * (0.35 + 0.65 * Math.min(1.0, vm + (held.a ? 0.3 : 0))));
      let sk = me.sk, bot = BOTS[0], d = 1e9;
      for (const c of BOTS) { const e = (c.x - me.x) ** 2 + (c.y - me.y) ** 2; if (e < d) { bot = c; d = e; } }
      const vb = Math.sqrt(bot.vx * bot.vx + bot.vy * bot.vy) / MAX_SPEED;
      d = Math.sqrt(d);
      const near = Math.max(0.25, 1 - d / 140);
      setFreq(nBot, 62 + 105 * Math.min(2.0, vb));
      setAmp(nBot, VOLUME * VOL_BOT * near * (0.4 + 0.6 * Math.min(1.0, vb)));
      sk = Math.max(sk, bot.sk * near);
      if (rally) { setFreq(nSk, 14 + 6 * Math.random()); sk *= 0.5 + 0.7 * Math.random(); }
      else setFreq(nSk, 42);
      setAmp(nSk, VOLUME * VOL_SKID * Math.min(1.0, sk));
    },
    mute() { if (ac) { setAmp(nMe, 0); setAmp(nBot, 0); setAmp(nSk, 0); } },
    thud(dog, c) {                    // tonfo: rumore molto basso che si spegne in 0,18 s
      if (!ac) return;
      const f = (dog ? 34 : 24) + 6 * Math.random();
      const buf = ac.createBuffer(1, wn.length, SR);
      buf.getChannelData(0).set(wn.map(s => s / 32768));
      const src = ac.createBufferSource(); src.buffer = buf; src.loop = true; src.playbackRate.value = f * wn.length / SR;
      const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = RALLY_CUT; lp.Q.value = 0.8;
      const g = ac.createGain(), t = ac.currentTime, a = VOLUME * VOL_THUD * (c === me ? 1.0 : 0.5);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + 0.003); g.gain.linearRampToValueAtTime(0, t + 0.183);
      src.connect(lp); lp.connect(g); g.connect(master);
      src.start(t); src.stop(t + 0.3);
    },
    suspend() { if (ac && ac.state === "running") ac.suspend(); },
  };
})();

function hit(dog, c) {
  sound.thud(dog, c);
  const f = Math.trunc(FPS * (dog ? FREEZE_DOG : FREEZE_MAN));
  facce.metti(c.k, F_RIDE);
  let o = null, d = 1e9;
  for (const q of CARS) {
    if (q === c) continue;
    if (FREEZE_ALL) { q.frz += f; facce.metti(q.k, F_PIANGE); }
    else { const e = (q.x - c.x) ** 2 + (q.y - c.y) ** 2; if (e < d) { o = q; d = e; } }
  }
  if (o) { o.frz += f; facce.metti(o.k, F_PIANGE); }
}

// ================================================================ cambio pista (load_track)
function loadTrack(n) {
  gSave();
  trackN = pymod(n, NPISTE);
  const name = NOMI[trackN], P = PISTE[trackN];
  slopes = SLOPES[name] || null;
  TRACK = P.map.slice();
  rally = P.rally;
  const { sx, sy, sd, ln } = P;
  resShown = false;
  skidPal[0] = 0; skidPal[1] = abgr(rally ? 0x5A3C1E : 0x2E2E34); skidPal[2] = abgr(0xC00000); skidPal[3] = abgr(0x700000);
  loadHi();
  decori.solid(name);
  // i riquadri delle facce negli angoli sono solo disegnati sopra: le auto ci passano sotto (sul PyGamer erano muri)
  skid.fill(0); skidLx.fill(0); skidI = 0;
  place(me, sx, sy, sd);
  pedoni.reset();
  decori.load(name);
  const ang = sd * Math.PI / 8, ca = Math.cos(ang), sa = Math.sin(ang);
  let k = 1;
  for (const [side, ahead] of GRID) {
    if (k >= NCAR) break;
    const ox = sx + ca * ahead - sa * side, oy = sy + sa * ahead + ca * side;
    const t = tileAt(ox, oy);
    if (blocked(ox, oy) || t === 103 || t === 102) continue;
    let free = true;
    for (let j = 0; j < k; j++) if ((CARS[j].x - ox) ** 2 + (CARS[j].y - oy) ** 2 < 64) { free = false; break; }
    if (free) { place(CARS[k], ox, oy, sd); k++; }
  }
  while (k < NCAR) { place(CARS[k], sx, sy, sd); k++; }
  cps = [];
  for (let i = 0; i + 2 < ln.length; i += 3) cps.push([AB.indexOf(ln[i]) * 2, AB.indexOf(ln[i + 1]) * 2, AB.indexOf(ln[i + 2]) / 20]);
  fin = 0;
  for (let i = 0; i < cps.length; i++)
    if ((cps[i][0] - sx) ** 2 + (cps[i][1] - sy) ** 2 < (cps[fin][0] - sx) ** 2 + (cps[fin][1] - sy) ** 2) fin = i;
  for (const c of BOTS) c.cp = (fin + 1) % cps.length;
  let gl = 0;
  for (let i = 0; i < cps.length; i++) { const p = cps[pymod(i - 1, cps.length)]; gl += Math.sqrt((cps[i][0] - p[0]) ** 2 + (cps[i][1] - p[1]) ** 2); }
  goal = Math.trunc(gl * (rally ? PACE_RALLY : PACE) * 1000);
  for (const c of BOTS) c.top = botTop[trackN * NCPU + c.k - 1];
  recReset();
  gLoad();
  [gp, gpK] = gpPick();
  useG = gp !== null;
  setPath(true);
  for (const c of BOTS) {
    c.mode = 0; c.rs = c.rr = -1;
    if (c.k > 1 && repHas(c)) repEnter(c);
  }
  tmX = TPOS[trackN * 2]; tmY = TPOS[trackN * 2 + 1];
  const now = ticks();
  for (const c of CARS) {
    c.t0 = now; c.gate = 0; const t = tileAt(c.x, c.y); c.onf = t === 70 || t === 102; c.laps = 0;
  }
  drawTimes();
  state = 0; win = -1; stopT = now;
  facce.partenza();
  capo.fill(-1);
  RT.fill(0);
  colonna("PISTA", 2, String(trackN + 1), 2, name, 1, true);
}

// ================================================================ un fotogramma di gara (race)
function race(steer) {
  if (me.frz) me.frz -= 1;
  else { step(me, steer, held.a, held.b); record(); follow(me); }
  const turn = frame % 3 + 1;
  for (const c of BOTS) {
    if (c.frz) { c.frz -= 1; continue; }
    const d = c.k === turn;
    if (c.mode) {
      if (d) follow(c);
      if (c.mode === 1) {
        if (c.ig) { c.ig -= 1; c.urto = false; }
        if (c.urto) { c.urto = false; c.mode = 2; c.rt = 0; }
        else { repStep(c); continue; }
      }
      c.urto = false;
      repBack(c);
      continue;
    }
    if (d && c.k > 1 && repHas(c) && repEnter(c)) { repBack(c); continue; }
    if (d || c.urto) {
      if (d) {
        if (follow(c) && useG) { c.idle = 0; if (c.vx * c.vx + c.vy * c.vy > 0.6) c.tries = 0; }
        rubber(c, where(me));
      }
      c.urto = false;
      if (!c.back) lost(c);
      if (useG) ghostTarget(c); else aiTarget(c);
    }
    const [s, ac, br] = aiControls(c, d || c.k === 1);
    step(c, s, ac, br);
    if (c.k === 1) record1(c);
  }
  for (const [i, j] of COPPIE) bump(CARS[i], CARS[j]);
  for (const c of CARS) lapCheck(c, c.k);
  pedoni.update();
  if (frame & 1) sound.update();
  eventi();
  frame += 1;
}

function eventi() {
  if (!me.frz && held.a && me.vx * me.vx + me.vy * me.vy < 0.04) {
    meFermo += 1;
    if (meFermo >= FPS * 1.0) { meFermo = 0; facce.metti(0, F_PIANGE); }
  } else meFermo = 0;
  for (const c of BOTS) { if (c.back && !c.bk) facce.metti(c.k, F_PIANGE); c.bk = c.back; }
  if (frame % 10) return;
  for (let k = 0; k < NCAR; k++) WH[k] = where(CARS[k]);
  COPPIE.forEach(([i, j], p) => {
    const a = CARS[i], b = CARS[j];
    const v = (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < 12 * 12;
    if (v && !vicini[p]) for (const k of [i, j]) if (facce.libera(k)) facce.metti(k, F_GUARDA);
    vicini[p] = v;
    if (pathN) {
      const gap = (WH[i] - WH[j]) * ptSec;
      if ((gap >= 0.2 && capo[p] !== i) || (gap <= -0.2 && capo[p] !== j)) {
        const nuovo = gap > 0 ? i : j;
        if (capo[p] >= 0) { facce.metti(nuovo, F_RIDE); facce.metti(nuovo === i ? j : i, F_PIANGE); }
        capo[p] = nuovo;
      }
    }
  });
}

// ================================================================ comandi
// Sul telefono: barra dello sterzo a livelli (0 dritto, 1 medio, 2 tutto) e pulsanti A e B.
// Ogni pressione diventa un "evento", come keypad sul PyGamer.
const held = { a: false, b: false };
const keys = new Set();
const events = [];
let padLevel = 0;
function readLevel() {             // -2..+2
  let lvl = padLevel;
  if (keys.has("ArrowLeft")) lvl = keys.has("Shift") ? -2 : -1;
  if (keys.has("ArrowRight")) lvl = keys.has("Shift") ? 2 : 1;
  return lvl;
}
let padAnalog = null;              // sterzo touch progressivo (-1..1), null se nessun dito
function readSteer() {
  if (padAnalog !== null && !keys.has("ArrowLeft") && !keys.has("ArrowRight")) return padAnalog;
  const lvl = readLevel();
  if (!lvl) return 0.0;
  let s = STEER_LEVELS[Math.abs(lvl) === 2 ? 1 : 0];
  if (rally && s < 1.0) s = "uUdD".includes(String.fromCharCode(tileAt(me.x, me.y))) ? STEER_MID_SLOPE : STEER_MID_RALLY;
  return lvl > 0 ? s : -s;
}

// ================================================================ scelta dei piloti (scelta.py)
const scelta = (() => {
  const PAG = 5, N = 10;
  const BUSTI = ASSETS.piloti.map(a => ({ b: b64(a.data), pal: palABGR(a.pal, true) }));
  const FAC = { b: b64(ASSETS.faccine.data), pal: palABGR(ASSETS.faccine.pal, false) };
  let sel = 0, who = "TU", whoCol = 0xFF4040, seq = null, shown = 0, prima = 0, quando = 0;
  // ORD = ordine delle faccine sullo schermo: il pilota scelto l'ultima volta (anche in una visita precedente) e' il primo.
  // sel e shown sono posizioni sullo schermo; ORD[posizione] e' il pilota (0..9).
  let ORD = [];
  function start() {
    let last = 0;
    try { last = Math.max(0, Math.min(N - 1, parseInt(localStorage.getItem("tr_pilota") || "0", 10) || 0)); } catch (e) {}
    ORD = [last]; for (let i = 0; i < N; i++) if (i !== last) ORD.push(i);
    sel = 0; who = "TU"; whoCol = 0xFF4040; seq = null; shown = 0; prima = readLevel() ? 9 : 0;
  }
  function move(d) {               // 1 su, 2 giu', 3/4 pagina
    let p = Math.floor(sel / PAG), k = sel % PAG;
    if (d === 1) k = pymod(k - 1, PAG); else if (d === 2) k = (k + 1) % PAG; else p = 1 - p;
    sel = p * PAG + k; shown = sel;
  }
  function confirm() {             // A: scelto! Poi le 3 CPU pescano a caso, sempre piu' piano
    if (seq) return;
    const mio = ORD[sel], altri = [];
    try { localStorage.setItem("tr_pilota", String(mio)); } catch (e) {}
    for (let i = 0; i < N; i++) if (i !== mio) altri.push(i);
    const steps = [];
    [[1, 0x4080FF], [2, 0x40D060], [3, 0xF0C800]].forEach(([k, col]) => {
      for (const t of [0.05, 0.05, 0.06, 0.08, 0.1, 0.12, 0.15, 0.2]) steps.push({ k, col, t, pick: true });
      steps.push({ k, col, t: 0.9, pick: false, take: true });
    });
    seq = { mio, altri, cpus: [], steps, i: 0, wait: 0, cur: 0 };
  }
  function tick() {
    // eventi: A conferma; tocco su una faccina = scegli (se gia' scelta: conferma); tocco sul busto = conferma
    while (events.length) {
      const e = events.shift();
      if (seq) continue;
      if (e.key === "A") confirm();
      else if (e.key === "TAP") {
        const [x, y] = e.pos;
        if (x >= 108 && x < 134) {
          const k = Math.max(0, Math.min(PAG - 1, Math.floor(y / 25))), s = Math.floor(sel / PAG) * PAG + k;
          if (s === sel) confirm(); else { sel = s; shown = sel; }
        } else if (x >= 134 && y >= 48 && y < 82) move(3);
        else if (x < 104) confirm();
      } else if (e.key === "UP") move(1);
      else if (e.key === "DOWN") move(2);
    }
    if (seq) {
      if (seq.wait > 0) { seq.wait--; return null; }
      if (seq.i >= seq.steps.length) return [seq.mio + 1, ...seq.cpus];
      const s = seq.steps[seq.i++];
      who = "CPU" + s.k; whoCol = s.col;
      if (s.pick) { seq.cur = choice(seq.altri); shown = ORD.indexOf(seq.cur); }
      if (s.take) { seq.altri.splice(seq.altri.indexOf(seq.cur), 1); seq.cpus.push(seq.cur + 1); }
      seq.wait = Math.round(s.t * FPS) - 1;
      return null;
    }
    // sterzo a destra o sinistra = cambia pagina (tenendo premuto ripete, come il joystick)
    const l = readLevel(), d = l > 0 ? 3 : l < 0 ? 4 : 0;
    if (prima === 9) { if (!d) prima = 0; return null; }   // aspetta che lo sterzo torni al centro
    if (d && (d !== prima || simMs - quando > 250)) { quando = simMs; move(d); }
    prima = d;
    return null;
  }
  function draw() {
    const c0 = abgr(0x19192D), c1 = abgr(0x20203A);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) PX[y * W + x] = y % 8 === 0 && x < 103 ? c1 : c0;
    const B = BUSTI[ORD[shown]];
    blit(B.b, 100, 0, 100, 128, B.pal, 2, 0);
    const p = Math.floor(shown / PAG);
    for (let k = 0; k < PAG; k++) blit(FAC.b, 200, ORD[p * PAG + k], 20, 23, FAC.pal, 112, 2 + k * 25);
    const cy = (shown % PAG) * 25, cc = abgr(0xFFDC00);
    for (let x = 0; x < 24; x++) { PX[cy * W + 110 + x] = cc; PX[(cy + 26) * W + 110 + x] = cc; }
    for (let y = 0; y < 27; y++) { PX[(cy + y) * W + 110] = cc; PX[(cy + y) * W + 133] = cc; }
    const ww = who.length * 8 - 2;
    textPX(who, Math.round(Math.min(147 - ww / 2, W - 1 - ww)), 10, whoCol, 2);
    textPX((p + 1) + "/2", 140, 56, 0xC8C8C8, 1);
    textPX("< >", 141, 70, 0xC8C8C8, 1);
    fillRect(4, 112, 98, 14, 0x101020);
    const n = PNOMI[ORD[shown]];
    textPX(n, Math.round(4 + (98 - (n.length * 8 - 2)) / 2), 114, 0xFFFFFF, 2);
  }
  return { start, tick, draw };
})();

// ================================================================ ciclo principale
let mode = "scelta";               // "scelta" = schermata dei piloti, "gioco" = gara
let moved = false;
scelta.start();

function newGame(p) {              // come supervisor.reload(): memoria pulita, pista 1
  PILOTI = p;
  resetMemory();
  frame = 0;
  mode = "gioco";
  loadTrack(0);
  events.length = 0;
  moved = readLevel() !== 0;
}
function backToChoice() { sound.mute(); gSave(); mode = "scelta"; events.length = 0; scelta.start(); }

function gameTick() {
  let touch = false, tasto = false;
  while (events.length) {
    const e = events.shift();
    if (e.key === "TAP" || e.key === "UP" || e.key === "DOWN") continue;
    tasto = true;
    if (e.key === "PILOTI") { if (state !== 1 && state !== 4) { backToChoice(); return; } continue; }
    if (e.key === "PAUSE") { if (state === 1) pauseNow(); else if (state === 0 || state === 2) touch = true; continue; }
    if (state !== 3) {
      if (e.key === "START") { sound.mute(); loadTrack(trackN + 1); }
      else if (e.key === "SELECT") { sound.mute(); loadTrack(trackN - 1); }
      else touch = true;
    }
  }
  const steer = readSteer(), m = readLevel() !== 0;
  if (m && !moved) touch = true;
  moved = m;

  if (state === 3) {
    if (lblTimer > 0) lblTimer--;
    else if (tasto) { state = 5; lblShown = false; risultati(); lblTimer = FPS >> 1; }
  } else if (state === 5) {
    if (lblTimer > 0) lblTimer--;
    else if (tasto) loadTrack(trackN);
  } else if (state === 4) {
    cnt -= 1;
    if (cnt <= 0) {
      const now = ticks();
      for (const c of CARS) c.t0 = c.t0 + now - stopT;
      state = 1;
      facce.reset();
      lblShown = false;
    } else if (cnt % FPS === 0) countBox(cnt / FPS);
  } else if (state !== 1) {
    if (touch) {
      state = 4;
      cnt = FPS * COUNTDOWN;
      facce.partenza();
      lblT0 = true;
      countBox(COUNTDOWN);
      lblShown = true;
    }
  } else {
    race(steer);
    if (win >= 0) {
      state = 3;
      sound.mute();
      facce.fine(win);
      if (win === 0) { colonna("HAI", 1, "VINTO", 1, LAPS + " GIRI", 2, true); lblPal[1] = TM_PAL[1]; }
      else { vince(PNOMI[PILOTI[win] - 1]); lblPal[1] = TM_PAL[win + 1]; }
      lblTimer = FPS;              // per 1 secondo i pulsanti non contano (come sul PyGamer)
      gSave();
    }
  }
  decori.update();
  facce.update();
}
function pauseNow() {
  state = 2;
  stopT = ticks();
  sound.mute();
  facce.pausa();
  colonna("PAUSA", 2, "TOCCA", 1, "E VAI", 1, false);
  gSave();
}

function drawGame() {
  PX.set(base);
  for (let i = 0; i < W * H; i++) if (skid[i]) PX[i] = skidPal[skid[i]];
  decori.drawGround();
  for (let y = 0; y < 13; y++) for (let x = 0; x < 40; x++) {
    const xx = tmX + x, yy = tmY + y;
    if (xx < W && yy < H) PX[yy * W + xx] = TM_ABGR[tm[y * 40 + x]];
  }
  const SW = CS * 48;
  for (const c of CARS) if (c.z) {
    const d = pymod(Math.trunc(c.h + 0.5), 16);
    blit(CAR_SHEET, SW, d, CS, CS, SH_PAL, Math.trunc(c.x) - (CS >> 1) - c.oy, Math.trunc(c.y) - (CS >> 1));
  }
  for (const c of CARS) if (c.fxf >= 0) blit(FX_SHEET, CS * 4, c.fxf, CS, CS, FX_PAL, Math.trunc(c.x) - (CS >> 1), Math.trunc(c.y) - (CS >> 1));
  pedoni.draw();
  for (const c of [BOTS[0], BOTS[1], BOTS[2], me]) {
    const d = pymod(Math.trunc(c.h + 0.5), 16);
    blit(CAR_SHEET, SW, d + 16 * c.tl, CS, CS, CAR_PALS[c.k], Math.trunc(c.x) - (CS >> 1) + c.ox, Math.trunc(c.y) - (CS >> 1) + c.oy);
  }
  decori.drawOver();
  if (lblShown) {
    const lp = lblPal.map(abgr);
    for (let y = 0; y < LBL_H; y++) for (let x = 0; x < LBL_W; x++) {
      const v = lbl[y * LBL_W + x];
      if (v || !lblT0) PX[(LBL_Y + y) * W + LBL_X + x] = lp[v];
    }
  }
  facce.draw();
  if (resShown) { const rp = resPal.map(abgr); for (let i = 0; i < W * H; i++) PX[i] = rp[res[i]]; drawResIcons(); }
}

let last = performance.now(), acc = 0;
function tick() {
  simMs += 1000 / FPS;
  if (mode === "scelta") { const r = scelta.tick(); if (r) newGame(r); }
  else gameTick();
}
function loop(now) {
  acc += Math.min(250, now - last); last = now;
  const dt = 1000 / FPS;
  while (acc >= dt) { tick(); acc -= dt; }
  if (mode === "scelta") scelta.draw(); else drawGame();
  cctx.putImageData(img, 0, 0);
  updateButtons();
  requestAnimationFrame(loop);
}
function updateButtons() {
  const g = mode === "gioco";
  for (const id of ["prev", "next", "pause"]) document.getElementById(id).disabled = !g;
  document.getElementById("piloti").disabled = !g || state === 1 || state === 4;
}

// ================================================================ tocchi, tastiera e pulsanti a schermo
function press(key, extra) { sound.start(); events.push(Object.assign({ key }, extra || {})); }
addEventListener("keydown", e => {
  if (e.repeat) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  keys.add(k);
  if (k === "x" || k === "Enter" || (k === "ArrowUp" && mode === "gioco")) { held.a = true; press("A"); }
  if (k === "z" || (k === "ArrowDown" && mode === "gioco")) { held.b = true; press("B"); }
  if (mode === "scelta" && k === "ArrowUp") press("UP");
  if (mode === "scelta" && k === "ArrowDown") press("DOWN");
  if (k === "n") press("START");
  if (k === "p") press("SELECT");
  if (k === " " || k === "Escape") press("PAUSE");
  if (e.key.startsWith("Arrow") || e.key === " ") e.preventDefault();
});
addEventListener("keyup", e => {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  keys.delete(k);
  if (k === "x" || k === "ArrowUp" || k === "Enter") held.a = false;
  if (k === "z" || k === "ArrowDown") held.b = false;
});
addEventListener("blur", () => { keys.clear(); held.a = held.b = false; });
document.addEventListener("visibilitychange", () => {   // app in sottofondo: pausa e salvataggio
  if (document.hidden) { if (mode === "gioco" && state === 1) pauseNow(); else gSave(); sound.suspend(); }
});

const pad = document.getElementById("steer"), knob = document.getElementById("knob");
// Sterzo che segue il dito: il punto dove appoggi il dito e' il centro (dritto). Se il dito va oltre
// il fondo corsa, il centro gli va dietro; cosi' appena torna indietro lo sterzo cambia subito, anche fuori dalla barra.
const padTouches = new Map();   // id -> { p: posizione del dito sull'asse dello sterzo, c: centro }
function padAxis(e) { return window.ROT ? e.clientY : e.clientX; }
// Sul PyGamer lo sterzo aveva solo 3 scatti (dritto, medio, tutto) per via del joystick. Sul touch e' progressivo:
// piu' sposti il dito piu' sterza, fino a tutto sterzo a PAD_R pixel dal centro (piccola zona morta al centro).
const PAD_R = 45, PAD_DEAD = 5;
function padUpdate() {
  let s = 0, an = null;
  const R = PAD_R;
  for (const t of padTouches.values()) {
    if (t.p > t.c + R) t.c = t.p - R;        // oltre il fondo: il centro segue il dito
    if (t.p < t.c - R) t.c = t.p + R;
    const f = (t.p - t.c) / R;
    knob.style.left = (50 + f * 33) + "%";
    const d = Math.abs(t.p - t.c);
    an = Math.sign(f) * Math.min(1, Math.max(0, (d - PAD_DEAD) / (R - PAD_DEAD)));
    s = Math.abs(f) < 0.15 ? 0 : Math.abs(f) >= 0.9 ? Math.sign(f) * 2 : Math.sign(f);   // per i menu
  }
  if (!padTouches.size) knob.style.left = "50%";
  padAnalog = an;
  padLevel = s;
  pad.dataset.lvl = Math.abs(s);
}
// Il dito puo' appoggiarsi ovunque nella meta' sinistra dello schermo (non sui tasti; nella scelta dei piloti
// lo schermo del gioco resta per toccare le faccine).
const rootEl = document.getElementById("root");
rootEl.addEventListener("pointerdown", e => {
  if (e.target.closest("button, .btn")) return;
  if (e.target === cv && mode === "scelta") return;
  if (e.target !== pad) {
    if (window.PAD_TOP != null) { if (e.clientY < window.PAD_TOP) return; }   // verticale: sotto il gioco
    else if (padAxis(e) >= (window.ROT ? innerHeight : innerWidth) / 2) return;   // orizzontale: meta' sinistra
  }
  sound.start();
  padTouches.set(e.pointerId, { p: padAxis(e), c: padAxis(e) });   // dove appoggi il dito diventa il centro
  padUpdate(); e.preventDefault();
});
addEventListener("pointermove", e => { const t = padTouches.get(e.pointerId); if (t) { t.p = padAxis(e); padUpdate(); } });
for (const ev of ["pointerup", "pointercancel"]) addEventListener(ev, e => { if (padTouches.delete(e.pointerId)) padUpdate(); });

function holdButton(el, key, name) {
  const ids = new Set();
  const set = () => { held[key] = ids.size > 0; el.classList.toggle("on", ids.size > 0); };
  el.addEventListener("pointerdown", e => { el.setPointerCapture(e.pointerId); if (!ids.size) press(name); ids.add(e.pointerId); set(); e.preventDefault(); });
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(ev, e => { ids.delete(e.pointerId); set(); });
}
holdButton(document.getElementById("btnA"), "a", "A");
holdButton(document.getElementById("btnB"), "b", "B");
document.getElementById("next").onclick = () => press("START");
document.getElementById("prev").onclick = () => press("SELECT");
document.getElementById("pause").onclick = () => press("PAUSE");
document.getElementById("piloti").onclick = () => press("PILOTI");
const btnMus = document.getElementById("mus");
btnMus.style.opacity = musica.on ? "1" : "0.4";
btnMus.onclick = () => { sound.start(); btnMus.style.opacity = musica.toggle() ? "1" : "0.4"; };
// tocco sullo schermo: posizione in pixel del PyGamer (serve nella scelta dei piloti)
cv.addEventListener("pointerdown", e => {
  if (mode !== "scelta") return;
  const r = cv.getBoundingClientRect();
  const x = window.ROT ? (e.clientY - r.top) / r.height * W : (e.clientX - r.left) / r.width * W;
  const y = window.ROT ? (r.right - e.clientX) / r.width * H : (e.clientY - r.top) / r.height * H;
  press("TAP", { pos: [x, y] });
  e.preventDefault();
});
document.getElementById("full").onclick = () => {
  const d = document.documentElement;
  if (document.fullscreenElement) document.exitFullscreen();
  else if (!d.requestFullscreen) fullFail();
  else d.requestFullscreen().catch(fullFail);   // resta nel verso in cui tieni il telefono (prima forzava l'orizzontale)
};
function fullFail() {
  const b = document.getElementById("full");
  b.textContent = "no";
  setTimeout(() => { b.style.display = "none"; }, 1500);
}
document.addEventListener("contextmenu", e => e.preventDefault());
// Su Android il browser lascia partire l'audio solo alla fine di un tocco (non all'inizio): cosi' la musica
// parte gia' al primo tocco nella scelta dei piloti, non solo quando comincia la gara.
for (const ev of ["pointerup", "touchend", "click", "keydown"]) document.addEventListener(ev, () => sound.start(), true);

requestAnimationFrame(loop);
