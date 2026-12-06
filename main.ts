// Kociemba two-phase solver, written from first principles for this entry.
// Cubie model and move definitions follow the published cube definition in
// generator/subject/cube.mjs (faces U,R,F,D,L,B; 54-letter facelet string;
// move number = face*3 + power, power 0 = quarter turn, 1 = half, 2 = prime).
// Phase 1 drives (twist, flip, UD-slice) to zero with IDA* over pruning
// tables built at startup by BFS. Phase 2 solves (corner perm, UD-edge perm,
// slice perm) with the ten G1 moves, again IDA* over BFS pruning tables.
// All budgets are node counts only: no clock, no randomness, no environment
// reads beyond the input/output directories, so two runs write equal bytes.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FACES = 'URFDLB';
const MOVE_NAMES = [];
for (let f = 0; f < 6; f++) for (const s of ['', '2', "'"]) MOVE_NAMES.push(FACES[f] + s);

// Quarter-turn data per face, as in the published cube definition:
// cp/co describe the corners, ep/eo the edges. Applying a quarter turn
// sends the cubie at position m.cp[to] to position `to`, twisting it by
// m.co[to] (corners) / m.eo[to] (edges).
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

// Facelet positions of each cubie, from the published definition.
const FIDX = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [FIDX('U', 9), FIDX('R', 1), FIDX('F', 3)], [FIDX('U', 7), FIDX('F', 1), FIDX('L', 3)],
  [FIDX('U', 1), FIDX('L', 1), FIDX('B', 3)], [FIDX('U', 3), FIDX('B', 1), FIDX('R', 3)],
  [FIDX('D', 3), FIDX('F', 9), FIDX('R', 7)], [FIDX('D', 1), FIDX('L', 9), FIDX('F', 7)],
  [FIDX('D', 7), FIDX('B', 9), FIDX('L', 7)], [FIDX('D', 9), FIDX('R', 9), FIDX('B', 7)],
];
const EDGE_FACELET = [
  [FIDX('U', 6), FIDX('R', 2)], [FIDX('U', 8), FIDX('F', 2)], [FIDX('U', 4), FIDX('L', 2)], [FIDX('U', 2), FIDX('B', 2)],
  [FIDX('D', 6), FIDX('R', 8)], [FIDX('D', 2), FIDX('F', 8)], [FIDX('D', 4), FIDX('L', 8)], [FIDX('D', 8), FIDX('B', 8)],
  [FIDX('F', 6), FIDX('R', 4)], [FIDX('F', 4), FIDX('L', 6)], [FIDX('B', 6), FIDX('L', 4)], [FIDX('B', 4), FIDX('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// --- cubie state helpers -------------------------------------------------
function newState() {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
           ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}
function quarterTurn(s, f) {
  const m = BASIC[f];
  const cp = s.cp.slice(), co = s.co.slice(), ep = s.ep.slice(), eo = s.eo.slice();
  for (let to = 0; to < 8; to++) { s.cp[to] = cp[m.cp[to]]; s.co[to] = (co[m.cp[to]] + m.co[to]) % 3; }
  for (let to = 0; to < 12; to++) { s.ep[to] = ep[m.ep[to]]; s.eo[to] = (eo[m.ep[to]] + m.eo[to]) % 2; }
}
function applyMove(s, m) { const reps = (m % 3) + 1; for (let k = 0; k < reps; k++) quarterTurn(s, (m / 3) | 0); }

function fromFacelets(str) {
  if (typeof str !== 'string' || !/^[URFDLB]{54}$/.test(str)) return null;
  for (let i = 0; i < 6; i++) if (str[9 * i + 4] !== FACES[i]) return null;
  const c = newState();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && str[CORNER_FACELET[i][ori]] !== 'U' && str[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = str[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = str[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === str[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j); c.cp[i] = j; c.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = str[EDGE_FACELET[i][0]], b = str[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j); c.ep[i] = j; c.eo[i] = o;
  }
  return c;
}

// --- coordinates ---------------------------------------------------------
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const Cnk = (n, k) => {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
};
const twistIdx = (s) => { let v = 0; for (let i = 0; i < 7; i++) v += s.co[i] * (3 ** i); return v; };
const flipIdx = (s) => { let v = 0; for (let i = 0; i < 11; i++) v += s.eo[i] * (2 ** i); return v; };
// Slice coordinate: positions of the four middle-slice edges (8..11), ranked
// so the solved arrangement (positions 8,9,10,11) is index 0.
function sliceIdx(s) {
  const p = [];
  for (let i = 0; i < 12; i++) if (s.ep[i] >= 8) p.push(i);
  const r = [11 - p[3], 11 - p[2], 11 - p[1], 11 - p[0]];
  return Cnk(r[0], 1) + Cnk(r[1], 2) + Cnk(r[2], 3) + Cnk(r[3], 4);
}
function permIdx(arr) {
  let v = 0;
  for (let i = 0; i < arr.length; i++) {
    let c = 0;
    for (let j = i + 1; j < arr.length; j++) if (arr[j] < arr[i]) c++;
    v += c * FACT[arr.length - 1 - i];
  }
  return v;
}
function permFromIdx(idx, n, base) {
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(base + i);
  const out = [];
  for (let i = 0; i < n; i++) { const f = FACT[n - 1 - i]; const q = (idx / f) | 0; out.push(avail.splice(q, 1)[0]); idx -= q * f; }
  return out;
}
function sliceEpFromIdx(idx) {
  // Invert the combinadic ranking above.
  let rem = idx; const r = [0, 0, 0, 0];
  for (let k = 4; k >= 1; k--) {
    let n = k - 1;
    while (Cnk(n + 1, k) <= rem) n++;
    r[k - 1] = n; rem -= Cnk(n, k);
  }
  const p = [11 - r[3], 11 - r[2], 11 - r[1], 11 - r[0]];
  const ep = new Array(12); const rest = [];
  for (let i = 0; i < 8; i++) rest.push(i);
  const pset = new Set(p);
  for (let i = 0; i < 12; i++) ep[i] = pset.has(i) ? 8 + p.indexOf(i) : rest.shift();
  return ep;
}

// --- move tables (computed once, deterministically) ----------------------
function buildMoveTable(n, buildState, extract, moves) {
  const tab = new Uint16Array(n * moves.length);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < moves.length; k++) {
      const s = buildState(i);
      applyMove(s, moves[k]);
      tab[i * moves.length + k] = extract(s);
    }
  }
  return tab;
}
const ALL18 = [...Array(18).keys()];
const twistState = (i) => { const s = newState(); let v = i; for (let j = 0; j < 7; j++) { s.co[j] = v % 3; v = (v / 3) | 0; } s.co[7] = (3 - (s.co.slice(0, 7).reduce((a, b) => a + b, 0) % 3)) % 3; return s; };
const flipState = (i) => { const s = newState(); let sum = 0; for (let j = 0; j < 11; j++) { s.eo[j] = (i >> j) & 1; sum += s.eo[j]; } s.eo[11] = sum % 2; return s; };
const sliceState = (i) => { const s = newState(); s.ep = sliceEpFromIdx(i); return s; };
const TWIST_MOVE = buildMoveTable(2187, twistState, twistIdx, ALL18);
const FLIP_MOVE = buildMoveTable(2048, flipState, flipIdx, ALL18);
const SLICE_MOVE = buildMoveTable(495, sliceState, sliceIdx, ALL18);

// Phase 2 moves: U, U2, U', D, D2, D', R2, L2, F2, B2.
const P2 = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
const cpState = (i) => { const s = newState(); s.cp = permFromIdx(i, 8, 0); return s; };
const ep8State = (i) => { const s = newState(); const p = permFromIdx(i, 8, 0); for (let j = 0; j < 8; j++) s.ep[j] = p[j]; return s; };
const spState = (i) => { const s = newState(); const p = permFromIdx(i, 4, 8); for (let j = 0; j < 4; j++) s.ep[8 + j] = p[j]; return s; };
const CP_MOVE = buildMoveTable(40320, cpState, (s) => permIdx(s.cp), P2);
const EP8_MOVE = buildMoveTable(40320, ep8State, (s) => permIdx(s.ep.slice(0, 8)), P2);
const SP_MOVE = buildMoveTable(24, spState, (s) => permIdx(s.ep.slice(8, 12).map((v) => v - 8)), P2);

// --- pruning tables by BFS -----------------------------------------------
function buildPrune(moveA, sizeA, moveB, sizeB, nMoves) {
  const total = sizeA * sizeB;
  const dist = new Int8Array(total).fill(-1);
  const queue = new Int32Array(total);
  dist[0] = 0; queue[0] = 0;
  let head = 0, tail = 1;
  while (head < tail) {
    const cur = queue[head++]; const a = (cur / sizeB) | 0; const b = cur % sizeB; const d = dist[cur];
    for (let k = 0; k < nMoves; k++) {
      const nx = moveA[a * nMoves + k] * sizeB + moveB[b * nMoves + k];
      if (dist[nx] < 0) { dist[nx] = d + 1; queue[tail++] = nx; }
    }
  }
  return dist;
}
const PRUNE_FLIP_SLICE = buildPrune(FLIP_MOVE, 2048, SLICE_MOVE, 495, 18);
const PRUNE_TWIST_SLICE = buildPrune(TWIST_MOVE, 2187, SLICE_MOVE, 495, 18);
const PRUNE_CP_SLICE = buildPrune(CP_MOVE, 40320, SP_MOVE, 24, 10);
const PRUNE_EP_SLICE = buildPrune(EP8_MOVE, 40320, SP_MOVE, 24, 10);

// --- IDA* search ----------------------------------------------------------
const counter = { n: 0 };
let nodeBudget = 0;
let aborted = false;

function dfsPhase1(tw, fl, sl, depth, prevFace, path, sols, maxSols) {
  if (aborted) return;
  if (++counter.n > nodeBudget) { aborted = true; return; }
  const h = Math.max(PRUNE_FLIP_SLICE[fl * 495 + sl], PRUNE_TWIST_SLICE[tw * 495 + sl]);
  if (h > depth) return;
  if (depth === 0) { if (tw === 0 && fl === 0 && sl === 0) sols.push(path.slice()); return; }
  // Expand the most promising moves first: children ordered by their
  // heuristic, ties broken by move number (deterministic).
  const kids = [];
  for (let m = 0; m < 18; m++) {
    const face = (m / 3) | 0;
    if (face === prevFace) continue;
    const ntw = TWIST_MOVE[tw * 18 + m], nfl = FLIP_MOVE[fl * 18 + m], nsl = SLICE_MOVE[sl * 18 + m];
    kids.push([Math.max(PRUNE_FLIP_SLICE[nfl * 495 + nsl], PRUNE_TWIST_SLICE[ntw * 495 + nsl]), m, ntw, nfl, nsl]);
  }
  kids.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
  for (const [, m, ntw, nfl, nsl] of kids) {
    path.push(m);
    dfsPhase1(ntw, nfl, nsl, depth - 1, (m / 3) | 0, path, sols, maxSols);
    path.pop();
    if (aborted || sols.length >= maxSols) return;
  }
}

function dfsPhase2(cp, ep, sp, depth, prevFace, path) {
  if (aborted) return null;
  if (++counter.n > nodeBudget) { aborted = true; return null; }
  const h = Math.max(PRUNE_CP_SLICE[cp * 24 + sp], PRUNE_EP_SLICE[ep * 24 + sp]);
  if (h > depth) return null;
  if (depth === 0) return (cp === 0 && ep === 0 && sp === 0) ? path.slice() : null;
  const kids = [];
  for (let k = 0; k < 10; k++) {
    const m = P2[k]; const face = (m / 3) | 0;
    if (face === prevFace) continue;
    const ncp = CP_MOVE[cp * 10 + k], nep = EP8_MOVE[ep * 10 + k], nsp = SP_MOVE[sp * 10 + k];
    kids.push([Math.max(PRUNE_CP_SLICE[ncp * 24 + nsp], PRUNE_EP_SLICE[nep * 24 + nsp]), k, ncp, nep, nsp]);
  }
  kids.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
  for (const [, k, ncp, nep, nsp] of kids) {
    const m = P2[k];
    path.push(m);
    const r = dfsPhase2(ncp, nep, nsp, depth - 1, (m / 3) | 0, path);
    path.pop();
    if (r !== null) return r;
    if (aborted) return null;
  }
  return null;
}

function solveCube(start) {
  const tw0 = twistIdx(start), fl0 = flipIdx(start), sl0 = sliceIdx(start);
  const cp0 = permIdx(start.cp), ep0 = permIdx(start.ep.slice(0, 8));
  const sp0 = permIdx(start.ep.slice(8, 12).map((v) => v - 8));
  // Phase 1: collect endpoints from the shallowest depth that yields any,
  // plus two depths deeper for variety (the pruning lower bound h0 can
  // sit several moves under the true phase-1 depth), within the budget.
  const h0 = Math.max(PRUNE_FLIP_SLICE[fl0 * 495 + sl0], PRUNE_TWIST_SLICE[tw0 * 495 + sl0]);
  const endpoints = [];
  counter.n = 0; aborted = false; nodeBudget = 8000000;
  let firstFound = -1;
  for (let d = h0; d <= 14 && endpoints.length < 300; d++) {
    const sols = [];
    dfsPhase1(tw0, fl0, sl0, d, -1, [], sols, 80);
    for (const p of sols) endpoints.push({ path: p, d });
    if (sols.length > 0 && firstFound < 0) firstFound = d;
    if (firstFound >= 0 && d >= firstFound + 4) break;
    if (aborted) break;
  }
  // Phase 2: shortest completion for each endpoint, keep the best total.
  // Endpoints are tried most promising first (shortest phase 1 plus
  // phase-2 lower bound). A quick pass over all of them finds easy
  // completions; a deep pass then spends more on the ones that can
  // still beat the best total found.
  const records = [];
  const seenStates = new Set();
  for (const epd of endpoints) {
    const st = { cp: start.cp.slice(), co: start.co.slice(), ep: start.ep.slice(), eo: start.eo.slice() };
    for (const m of epd.path) applyMove(st, m);
    const cp = permIdx(st.cp), ep = permIdx(st.ep.slice(0, 8)), sp = permIdx(st.ep.slice(8, 12).map((v) => v - 8));
    const stateKey = cp + ',' + ep + ',' + sp;
    if (seenStates.has(stateKey)) continue; // same phase-2 state, shorter path kept
    seenStates.add(stateKey);
    const h2 = Math.max(PRUNE_CP_SLICE[cp * 24 + sp], PRUNE_EP_SLICE[ep * 24 + sp]);
    records.push({ epd, cp, ep, sp, h2 });
  }
  records.sort((a, b) => ((a.epd.d + a.h2) - (b.epd.d + b.h2)) || (a.epd.d - b.epd.d));
  let best = null;
  const tryEndpoint = (rec, budget) => {
    const cap = best === null ? 18 : Math.min(18, best.length - rec.epd.d - 1);
    if (best !== null && rec.epd.d + rec.h2 > cap) return;
    counter.n = 0; nodeBudget = budget;
    for (let d2 = rec.h2; d2 <= cap; d2++) {
      aborted = false;
      const found = dfsPhase2(rec.cp, rec.ep, rec.sp, d2, -1, []);
      if (found !== null) {
        const total = rec.epd.path.concat(found);
        if (best === null || total.length < best.length) best = total;
        return;
      }
      if (aborted) return;
    }
  };
  for (const rec of records.slice(0, 40)) { tryEndpoint(rec, 400000); if (best !== null && best.length <= 19) break; }
  if (best === null || best.length > 20) {
    for (const rec of records.slice(0, 12)) { tryEndpoint(rec, 3000000); if (best !== null && best.length <= 20) break; }
  }
  if (best === null || best.length > 21) {
    for (const rec of records.slice(0, 4)) { tryEndpoint(rec, 8000000); if (best !== null && best.length <= 21) break; }
  }
  if (best !== null) return best;
  // Rescue pass: a much larger phase-2 budget on the collected endpoints,
  // most promising first. A solution always exists, so this must succeed
  // on any legal cube.
  for (const rec of records) {
    counter.n = 0; nodeBudget = 6000000;
    for (let d2 = rec.h2; d2 <= 18; d2++) {
      aborted = false;
      const found = dfsPhase2(rec.cp, rec.ep, rec.sp, d2, -1, []);
      if (found !== null) return rec.epd.path.concat(found);
      if (aborted) break;
    }
  }
  counter.n = 0; aborted = false; nodeBudget = 4000000;
  const sols = [];
  for (let d = h0; d <= 14 && sols.length === 0; d++) dfsPhase1(tw0, fl0, sl0, d, -1, [], sols, 1);
  if (sols.length === 0) throw new Error('phase 1 failed');
  const st = { cp: start.cp.slice(), co: start.co.slice(), ep: start.ep.slice(), eo: start.eo.slice() };
  for (const m of sols[0]) applyMove(st, m);
  const cp = permIdx(st.cp), ep = permIdx(st.ep.slice(0, 8)), sp = permIdx(st.ep.slice(8, 12).map((v) => v - 8));
  const h2 = Math.max(PRUNE_CP_SLICE[cp * 24 + sp], PRUNE_EP_SLICE[ep * 24 + sp]);
  counter.n = 0; nodeBudget = 8000000;
  for (let d2 = h2; d2 <= 18; d2++) {
    aborted = false;
    const found = dfsPhase2(cp, ep, sp, d2, -1, []);
    if (found !== null) return sols[0].concat(found);
    if (aborted) break;
  }
  throw new Error('phase 2 failed');
}

// --- driver ----------------------------------------------------------------
const IN = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(IN).sort()) {
  const facelets = readFileSync(join(IN, id, 'cube.txt'), 'utf8').trim();
  const cube = fromFacelets(facelets);
  if (cube === null) throw new Error('bad cube.txt in ' + id);
  const moves = solveCube(cube);
  mkdirSync(join(OUT, id), { recursive: true });
  writeFileSync(join(OUT, id, 'solution.txt'), moves.map((m) => MOVE_NAMES[m]).join(' ') + '\n');
}
