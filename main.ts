// Sofa Fluff Denial — one original editorial-cartoon picture, drawn in code.
// A proud golden retriever sits amid exploded sofa-cushion fluff, one paw
// raised in an oath, insisting it never touched the cushion.
// Pure Node standard library: a small supersampling rasteriser + PNG writer,
// so the entry runs anywhere Node 22 runs, with nothing to install.
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

type Col = [number, number, number, number?];
type Pt = [number, number];

const S = 2; // supersample factor, box-downsampled for anti-aliasing
const W = 1024;
const H = 1024;
const px = new Uint8ClampedArray(W * S * H * S * 3);

const INK: Col = [58, 36, 24];
const CREAM: Col = [247, 227, 194];
const TEAL: Col = [27, 116, 114];
const TEAL_D: Col = [18, 88, 90];
const TEAL_L: Col = [52, 150, 144];
const GOLD: Col = [232, 169, 78];
const GOLD_L: Col = [246, 196, 110];
const GOLD_D: Col = [198, 128, 52];
const PALE: Col = [252, 231, 196];
const FLUFF: Col = [255, 252, 246];
const FLUFF_S: Col = [238, 226, 205];
const CORAL: Col = [216, 72, 62];
const PINK: Col = [238, 150, 140];

function blend(x: number, y: number, c: Col): void {
  if (x < 0 || y < 0 || x >= W * S || y >= H * S) return;
  const i = (y * W * S + x) * 3;
  const a = c[3] === undefined ? 1 : c[3];
  if (a >= 1) {
    px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
  } else {
    px[i] = px[i] * (1 - a) + c[0] * a;
    px[i + 1] = px[i + 1] * (1 - a) + c[1] * a;
    px[i + 2] = px[i + 2] * (1 - a) + c[2] * a;
  }
}

// Fill every supersampled pixel whose centre (in 1024-space) passes `inside`,
// scanning only the given bounding box.
function fill(
  x0: number, y0: number, x1: number, y1: number,
  inside: (x: number, y: number) => boolean, c: Col,
): void {
  const ax = Math.max(0, Math.floor(x0 * S));
  const ay = Math.max(0, Math.floor(y0 * S));
  const bx = Math.min(W * S - 1, Math.ceil(x1 * S));
  const by = Math.min(H * S - 1, Math.ceil(y1 * S));
  for (let y = ay; y <= by; y++) {
    for (let x = ax; x <= bx; x++) {
      if (inside((x + 0.5) / S, (y + 0.5) / S)) blend(x, y, c);
    }
  }
}

function ellipse(cx: number, cy: number, rx: number, ry: number, c: Col, rot = 0): void {
  const r = Math.max(rx, ry);
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  fill(cx - r, cy - r, cx + r, cy + r, (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    const u = (dx * cos + dy * sin) / rx;
    const v = (-dx * sin + dy * cos) / ry;
    return u * u + v * v <= 1;
  }, c);
}

// Ellipse with a cartoon ink outline.
function oellipse(cx: number, cy: number, rx: number, ry: number, c: Col, rot = 0, w = 6): void {
  ellipse(cx, cy, rx + w, ry + w, INK, rot);
  ellipse(cx, cy, rx, ry, c, rot);
}

function rrect(x: number, y: number, w: number, h: number, rad: number, c: Col): void {
  fill(x, y, x + w, y + h, (qx, qy) => {
    const dx = Math.max(x + rad - qx, qx - (x + w - rad), 0);
    const dy = Math.max(y + rad - qy, qy - (y + h - rad), 0);
    return dx * dx + dy * dy <= rad * rad;
  }, c);
}

function orrect(x: number, y: number, w: number, h: number, rad: number, c: Col, ow = 6): void {
  rrect(x - ow, y - ow, w + 2 * ow, h + 2 * ow, rad + ow, INK);
  rrect(x, y, w, h, rad, c);
}

// Scanline polygon fill.
function polygon(pts: Pt[], c: Col): void {
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const ay = Math.max(0, Math.floor(y0 * S));
  const by = Math.min(H * S - 1, Math.ceil(y1 * S));
  for (let y = ay; y <= by; y++) {
    const qy = (y + 0.5) / S;
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [ax, ayy] = pts[i];
      const [bx, byy] = pts[(i + 1) % pts.length];
      if ((ayy <= qy && byy > qy) || (byy <= qy && ayy > qy)) {
        xs.push(ax + ((qy - ayy) / (byy - ayy)) * (bx - ax));
      }
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const sx = Math.max(0, Math.round(xs[i] * S));
      const ex = Math.min(W * S - 1, Math.round(xs[i + 1] * S));
      for (let x = sx; x <= ex; x++) blend(x, y, c);
    }
  }
}

function capsule(a: Pt, b: Pt, w: number, c: Col): void {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy || 1;
  const r = w / 2;
  fill(Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r,
    Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r, (x, y) => {
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len2));
      const ex = a[0] + t * dx - x;
      const ey = a[1] + t * dy - y;
      return ex * ex + ey * ey <= r * r;
    }, c);
}

function stroke(pts: Pt[], w: number, c: Col, closed = false): void {
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) capsule(pts[i], pts[(i + 1) % pts.length], w, c);
}

function arc(cx: number, cy: number, rx: number, ry: number,
  a0: number, a1: number, w: number, c: Col): void {
  const steps = Math.max(8, Math.floor(Math.abs(a1 - a0) * Math.max(rx, ry) / 3));
  let prev: Pt = [cx + rx * Math.cos(a0), cy + ry * Math.sin(a0)];
  for (let i = 1; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    const p: Pt = [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
    capsule(prev, p, w, c);
    prev = p;
  }
}

function bezier(p0: Pt, p1: Pt, p2: Pt, p3: Pt, w: number, c: Col): void {
  let prev = p0;
  for (let i = 1; i <= 40; i++) {
    const t = i / 40;
    const u = 1 - t;
    const p: Pt = [
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ];
    capsule(prev, p, w, c);
    prev = p;
  }
}

// Deterministic pseudo-random from a seed, for fluff scatter.
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// A cloud of cushion stuffing: overlapping puffs with one shared ink outline.
function fluff(cx: number, cy: number, r: number, seed: number, shade = false): void {
  const rand = rng(seed);
  const puffs: [number, number, number][] = [[cx, cy, r * 0.62]];
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand() * 0.7;
    const d = r * (0.42 + rand() * 0.25);
    puffs.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.78, r * (0.34 + rand() * 0.22)]);
  }
  for (const [x, y, pr] of puffs) ellipse(x, y, pr + 5, pr * 0.86 + 5, INK);
  for (const [x, y, pr] of puffs) ellipse(x, y, pr, pr * 0.86, shade ? FLUFF_S : FLUFF);
  // soft inner shadow crescents so the stuffing reads as volume, not blobs
  for (const [x, y, pr] of puffs.slice(1, 4)) {
    arc(x, y + pr * 0.18, pr * 0.62, pr * 0.5, Math.PI * 0.15, Math.PI * 0.85, 5, FLUFF_S);
  }
}

// Stroke-font glyphs on a 4x6 grid, for the speech bubble.
const GLYPH: Record<string, Pt[][]> = {
  I: [[[0, 0], [4, 0]], [[2, 0], [2, 6]], [[0, 6], [4, 6]]],
  N: [[[0, 6], [0, 0], [4, 6], [4, 0]]],
  E: [[[4, 0], [0, 0], [0, 6], [4, 6]], [[0, 3], [3, 3]]],
  V: [[[0, 0], [2, 6], [4, 0]]],
  R: [[[0, 6], [0, 0], [3, 0], [4, 1], [4, 2], [3, 3], [0, 3]], [[2, 3], [4, 6]]],
  T: [[[0, 0], [4, 0]], [[2, 0], [2, 6]]],
  O: [[[1, 0], [3, 0], [4, 1], [4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0]]],
  U: [[[0, 0], [0, 5], [1, 6], [3, 6], [4, 5], [4, 0]]],
  C: [[[4, 1], [3, 0], [1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5]]],
  H: [[[0, 0], [0, 6]], [[4, 0], [4, 6]], [[0, 3], [4, 3]]],
  D: [[[0, 6], [0, 0], [2, 0], [4, 2], [4, 4], [2, 6], [0, 6]]],
  "!": [[[2, 0], [2, 4]]],
};

function textLine(s: string, cx: number, cy: number, size: number, c: Col): void {
  const adv = size * 0.92;
  let x = cx - (adv * s.length - size * 0.3) / 2;
  for (const ch of s) {
    if (ch === "!") ellipse(x + size * 0.31, cy + size * 0.92, size * 0.09, size * 0.09, c);
    const g = GLYPH[ch];
    if (g) {
      for (const line of g) {
        stroke(line.map(([gx, gy]) => [x + (gx / 4) * size * 0.62, cy + (gy / 6) * size] as Pt),
          size * 0.17, c);
      }
    }
    x += adv;
  }
}

function background(): void {
  // warm wall, lighter behind the dog
  for (let y = 0; y < H; y++) {
    const t = y / H;
    const c: Col = [250 - 26 * t, 231 - 34 * t, 198 - 44 * t];
    for (let sy = 0; sy < S; sy++) {
      for (let x = 0; x < W * S; x++) blend(x, y * S + sy, c);
    }
  }
  // comic starburst halo behind the hero
  const burst: Pt[] = [];
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const r = i % 2 === 0 ? 395 : 318;
    burst.push([512 + Math.cos(a) * r, 500 + Math.sin(a) * r * 0.94]);
  }
  polygon(burst, [255, 214, 140, 0.55]);
  // floor and rug
  rrect(-20, 828, 1064, 220, 4, [196, 132, 84]);
  stroke([[-20, 828], [1044, 828]], 7, INK);
  ellipse(512, 930, 470, 96, [176, 74, 66]);
  ellipse(512, 930, 428, 80, [205, 102, 84]);
  ellipse(512, 930, 372, 62, [222, 138, 104]);
  // crooked framed portrait of the dog as a haloed angel, knocked askew
  polygon([[776, 64], [932, 84], [916, 240], [760, 220]], [146, 96, 58]);
  polygon([[792, 82], [916, 98], [902, 222], [778, 206]], [214, 232, 226]);
  ellipse(846, 158, 42, 38, GOLD_L);
  ellipse(812, 140, 16, 30, GOLD_D, 0.5);
  ellipse(880, 140, 16, 30, GOLD_D, -0.5);
  arc(846, 112, 34, 12, 0, Math.PI * 2, 7, [240, 190, 70]);
  ellipse(832, 156, 6, 8, INK);
  ellipse(860, 156, 6, 8, INK);
  arc(846, 172, 16, 10, Math.PI * 0.1, Math.PI * 0.9, 5, INK);
}

function sofa(): void {
  // backrest and arms
  orrect(96, 392, 832, 330, 56, TEAL);
  orrect(96, 392, 832, 120, 56, TEAL_L);
  // button tufting on the backrest
  for (const bx of [210, 360, 664, 814]) {
    for (const by of [452, 532]) ellipse(bx, by, 10, 10, TEAL_D);
  }
  // seat: right cushion intact, left cushion torn open
  orrect(560, 618, 318, 104, 34, TEAL_L);
  stroke([[586, 646], [852, 646]], 5, TEAL_D);
  orrect(146, 618, 318, 104, 34, TEAL_D);
  // torn fabric flaps of the exploded cushion, curling back
  polygon([[170, 640], [300, 586], [330, 648], [230, 682], [176, 676]], [240, 178, 84]);
  polygon([[330, 648], [452, 600], [470, 664], [380, 694]], [222, 156, 70]);
  stroke([[170, 640], [300, 586], [330, 648]], 6, INK);
  stroke([[330, 648], [452, 600], [470, 664]], 6, INK);
  // stuffing erupting from the tear, behind where the dog will sit
  fluff(300, 596, 96, 11);
  fluff(196, 640, 66, 23);
  fluff(420, 622, 72, 37);
  // arms in front of the seat ends
  orrect(64, 540, 128, 252, 48, TEAL);
  orrect(832, 540, 128, 252, 48, TEAL);
  ellipse(128, 566, 52, 30, TEAL_L);
  ellipse(896, 566, 52, 30, TEAL_L);
  // the wreck, readable either side of the sitter: left seat cushion ripped
  // open with stuffing spilling over its front edge, right cushion untouched
  ellipse(256, 664, 66, 40, [16, 62, 64]);
  polygon([[196, 636], [262, 612], [300, 652], [238, 686], [200, 678]], [240, 178, 84]);
  stroke([[196, 636], [262, 612], [300, 652]], 6, INK);
  stroke([[214, 648], [272, 632]], 5, [184, 112, 48]);
  stroke([[222, 666], [284, 650]], 5, [184, 112, 48]);
  fluff(252, 700, 58, 181);
  fluff(196, 742, 44, 191);
  ellipse(772, 664, 13, 13, TEAL_D);
  stroke([[724, 628], [820, 628]], 5, TEAL_D);
  // stubby wooden feet
  rrect(140, 792, 34, 48, 8, [120, 78, 46]);
  rrect(850, 792, 34, 48, 8, [120, 78, 46]);
}

function dog(): void {
  // tail sweeping out to the right, wag arcs showing it is still wagging
  bezier([668, 800], [806, 806], [872, 724], [856, 628], 62, INK);
  bezier([668, 800], [806, 806], [872, 724], [856, 628], 48, GOLD_D);
  bezier([668, 800], [790, 792], [842, 716], [834, 640], 22, GOLD_L);
  arc(856, 660, 58, 92, -0.7, 0.7, 7, INK);
  arc(878, 660, 58, 92, -0.7, 0.7, 7, [120, 84, 52, 0.7]);
  // haunches splayed either side, sitting squarely in the wreckage
  oellipse(348, 806, 118, 104, GOLD, 0.35);
  oellipse(676, 806, 118, 104, GOLD, -0.35);
  // hind paws poking forward
  oellipse(316, 908, 74, 38, GOLD_L, 0.15);
  oellipse(708, 908, 74, 38, GOLD_L, -0.15);
  for (const tx of [282, 316, 350]) stroke([[tx, 884], [tx - 4, 908]], 6, INK);
  for (const tx of [674, 708, 742]) stroke([[tx, 884], [tx + 4, 908]], 6, INK);
  // proud chest-out torso
  oellipse(512, 676, 196, 238, GOLD);
  ellipse(512, 706, 128, 182, PALE);
  // chest fluff ruff, half dog, half cushion stuffing
  fluff(512, 560, 74, 41);
  // left front leg planted straight and virtuous
  capsule([420, 690], [404, 884], 86, INK);
  capsule([420, 690], [404, 884], 70, GOLD);
  oellipse(402, 902, 58, 34, GOLD_L);
  for (const tx of [374, 402, 430]) stroke([[tx, 882], [tx, 904]], 6, INK);
  // right front leg raised in an oath: paw to the viewer, pads showing,
  // clear of the ear so the gesture reads at a glance
  capsule([606, 664], [742, 552], 88, INK);
  capsule([606, 664], [742, 552], 72, GOLD);
  oellipse(778, 496, 72, 86, GOLD_L, -0.2);
  ellipse(778, 534, 37, 29, PINK);
  ellipse(730, 452, 16, 22, PINK, -0.3);
  ellipse(766, 436, 17, 24, PINK);
  ellipse(802, 442, 16, 22, PINK, 0.3);
  ellipse(828, 476, 14, 19, PINK, 0.55);
  // a tuft of evidence stuck to the oath paw
  fluff(834, 552, 38, 53);
  // collar with a tag, worn like a medal of innocence
  arc(512, 512, 148, 86, Math.PI * 0.08, Math.PI * 0.92, 30, INK);
  arc(512, 512, 148, 86, Math.PI * 0.08, Math.PI * 0.92, 20, CORAL);
  oellipse(512, 606, 26, 30, [244, 196, 84]);
  ellipse(512, 600, 8, 8, [255, 232, 160]);
  // long floppy ears, darker than the head
  oellipse(352, 402, 62, 158, GOLD_D, 0.28);
  oellipse(672, 402, 62, 158, GOLD_D, -0.28);
  ellipse(360, 430, 34, 116, [176, 108, 44], 0.28);
  ellipse(664, 430, 34, 116, [176, 108, 44], -0.28);
  // a torn cushion-fabric flap landed on one ear like a guilty hat
  polygon([[606, 262], [706, 226], [730, 300], [640, 330]], [240, 178, 84]);
  stroke([[606, 262], [706, 226], [730, 300], [640, 330], [606, 262]], 6, INK);
  // head held high
  oellipse(512, 372, 188, 168, GOLD_L);
  ellipse(512, 316, 150, 104, [250, 210, 140]);
  // cheeks and muzzle, chin up
  ellipse(420, 452, 72, 56, PALE);
  ellipse(604, 452, 72, 56, PALE);
  oellipse(512, 448, 104, 76, PALE);
  // nose, with one incriminating tuft of fluff stuck to it
  oellipse(512, 414, 46, 34, [52, 38, 34]);
  ellipse(494, 402, 16, 10, [140, 118, 108]);
  fluff(566, 398, 34, 67);
  // smug little smirk, shifted to one side
  bezier([468, 478], [506, 502], [552, 500], [578, 470], 8, INK);
  capsule([578, 470], [592, 458], 8, INK);
  // half-closed eyes glancing away, eyebrows raised in injured innocence
  for (const ex of [430, 594]) {
    ellipse(ex, 352, 34, 30, [255, 255, 255]);
    ellipse(ex - 14, 350, 14, 16, INK);
    ellipse(ex - 19, 343, 5, 6, [255, 255, 255]);
    // droopy lid over the top of the eye: smug, not startled
    ellipse(ex, 322, 38, 24, GOLD_L);
    arc(ex, 340, 37, 26, Math.PI * 1.1, Math.PI * 1.9, 9, INK);
    arc(ex, 300, 42, 22, Math.PI * 1.12, Math.PI * 1.88, 10, GOLD_D);
  }
  // forehead wrinkles of a dog protesting too much
  arc(512, 292, 58, 20, Math.PI * 1.15, Math.PI * 1.85, 6, GOLD_D);
  // the fluff wig: a whole cloud of stuffing worn as a crown
  fluff(512, 196, 92, 71);
  fluff(408, 232, 54, 83);
  fluff(620, 230, 58, 97);
}

function foreground(): void {
  // drifts of stuffing banked around the sitter, paws left visible
  fluff(206, 856, 92, 103);
  fluff(824, 862, 88, 109);
  fluff(512, 946, 76, 127, true);
  fluff(120, 742, 62, 131);
  fluff(912, 736, 66, 139);
  // floating puffs still settling from the explosion
  fluff(168, 356, 44, 149);
  fluff(872, 330, 50, 157);
  fluff(700, 120, 34, 163);
  fluff(262, 470, 36, 167);
  // loose feathers of stuffing drifting down
  const rand = rng(2026);
  for (let i = 0; i < 46; i++) {
    const x = 70 + rand() * 884;
    const y = 90 + rand() * 760;
    const r = 4 + rand() * 8;
    const rot = rand() * 3;
    // keep drifting specks off the face, where they would read as spots
    const onFace = ((x - 512) / 210) ** 2 + ((y - 380) / 190) ** 2 < 1;
    if (!onFace) ellipse(x, y, r, r * 0.72, [255, 253, 248, 0.9], rot);
  }
}

function speech(): void {
  // bubble, top left, tail pointing down toward the smirk
  polygon([[318, 188], [404, 318], [438, 200]], FLUFF);
  stroke([[318, 188], [404, 318]], 6, INK);
  stroke([[404, 318], [438, 200]], 6, INK);
  orrect(36, 44, 478, 158, 58, FLUFF);
  textLine("I NEVER", 275, 76, 50, INK);
  textLine("TOUCHED IT!", 275, 140, 44, CORAL);
}

function downsample(): Uint8Array {
  const out = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      for (let ch = 0; ch < 3; ch++) {
        let sum = 0;
        for (let dy = 0; dy < S; dy++) {
          for (let dx = 0; dx < S; dx++) {
            sum += px[((y * S + dy) * W * S + x * S + dx) * 3 + ch];
          }
        }
        out[o + ch] = sum / (S * S);
      }
    }
  }
  return out;
}

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(rgb: Uint8Array): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolour
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    raw.set(rgb.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// Final evidence details: the small cues that sell the denial.
function evidence(): void {
  // feathered retriever chest scallops over the pale bib
  for (const [cx, cy, r] of [[462, 652, 34], [512, 676, 38], [562, 652, 34],
    [478, 724, 32], [540, 724, 32], [512, 788, 30]] as [number, number, number][]) {
    arc(cx, cy, r, r * 0.62, Math.PI * 0.08, Math.PI * 0.92, 6, [222, 178, 116]);
  }
  // innocence sparkles, twinkling far too hard around the portrait and wig
  for (const [cx, cy, r] of [[700, 262, 20], [252, 292, 16], [884, 448, 18],
    [150, 486, 14]] as [number, number, number][]) {
    polygon([[cx, cy - r], [cx + r * 0.24, cy - r * 0.24], [cx + r, cy],
      [cx + r * 0.24, cy + r * 0.24], [cx, cy + r], [cx - r * 0.24, cy + r * 0.24],
      [cx - r, cy], [cx - r * 0.24, cy - r * 0.24]], [244, 190, 84]);
  }
  // oath-paw wave motion arcs
  arc(786, 500, 104, 118, -0.85, 0.35, 7, INK);
  arc(786, 500, 128, 142, -0.7, 0.2, 6, [120, 84, 52, 0.65]);
  // zipper teeth along the cushion-fabric flap on the ear
  for (let i = 0; i < 6; i++) {
    const zx = 648 + i * 14;
    stroke([[zx, 322 - i * 4], [zx + 7, 308 - i * 4]], 5, [120, 78, 46]);
  }
  // a trail of small paw prints in the stuffing, leading away to the right:
  // the dog would like the court to note somebody else was here
  for (const [cx, cy, r, rot] of [[806, 934, 17, 0.5], [862, 906, 15, 0.5],
    [914, 872, 13, 0.5], [958, 834, 11, 0.5]] as [number, number, number, number][]) {
    ellipse(cx, cy, r, r * 0.8, [150, 74, 62, 0.75], rot);
    ellipse(cx - r * 0.85, cy - r * 0.75, r * 0.34, r * 0.42, [150, 74, 62, 0.75], rot);
    ellipse(cx, cy - r * 1.05, r * 0.36, r * 0.44, [150, 74, 62, 0.75], rot);
    ellipse(cx + r * 0.85, cy - r * 0.75, r * 0.34, r * 0.42, [150, 74, 62, 0.75], rot);
  }
  // one last tuft caught on the collar tag
  fluff(548, 622, 26, 211);
}

background();
sofa();
dog();
foreground();
evidence();
speech();

const png = encodePng(downsample());
try {
  mkdirSync("/output", { recursive: true });
  writeFileSync("/output/entry.png", png);
} catch {
  mkdirSync("out", { recursive: true });
  writeFileSync("out/entry.png", png);
}
