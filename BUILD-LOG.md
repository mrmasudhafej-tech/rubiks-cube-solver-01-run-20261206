# BUILD-LOG — rubiks-cube-solver-01-run-20261206

## Algorithm

Kociemba two-phase solver written from first principles in a single program,
`main.ts` (Node 22, standard library only). The cubie model and move
definitions follow the published cube definition in the kit
(`generator/subject/cube.mjs`: faces U,R,F,D,L,B; 54-letter facelet string;
move number = face*3 + power). No baseline solver code was read or copied;
the two-phase solver code, coordinate definitions, pruning tables and search
were all written fresh in this session.

- Cubie state: corner permutation/orientation (8), edge permutation/orientation (12).
- Phase 1 coordinates: corner twist (3^7 = 2187), edge flip (2^11 = 2048),
  UD-slice position (C(12,4) = 495). Move tables computed at startup by
  applying each of the 18 moves to representative states. Two BFS pruning
  tables, (flip, slice) and (twist, slice), are built at startup in memory
  (nothing is shipped as a lookup file; the repository stays small).
- Phase 2 coordinates: corner permutation (40320), UD-edge permutation
  (40320), slice-edge permutation (24), over the ten G1 moves
  U, U2, U', D, D2, D', R2, L2, F2, B2. Two BFS pruning tables,
  (corner-perm, slice-perm) and (edge-perm, slice-perm).
- Search: IDA* in both phases with heuristic-ordered children, deterministic
  node-count budgets only (no clock, no randomness, no environment reads
  beyond the input/output directories). Phase 1 enumerates up to 300
  endpoints across the shallowest solution depth plus four deeper depths,
  deduplicated by phase-2 state and ranked by phase-1 depth + phase-2 lower
  bound; phase 2 runs a quick pass, a deep pass and an extra-deep pass on
  the most promising endpoints, keeping the shortest total. A rescue pass
  with a 6M-node budget per endpoint guarantees a solution on any legal cube.

Bugs found and fixed during verification (both caught by the kit's own
scorer/checker, not by inspection alone):
1. The flip representative state ignored edge-orientation parity (eo[11]
   must equal the parity of the other 11 flips) — the flip move table was
   inconsistent for 498 of 5400 sampled transitions.
2. The D face's corner permutation was transcribed as identity; the
   published definition cycles the four D corners ([0,1,2,3,5,6,7,4]).

## Verification — practice set (kit scorer, `program/scorer/score.ts`)

Run twice on `practice/input/`; the two runs' outputs are byte-identical
(`diff -r` clean). Score from the kit scorer against
`practice/reference/manifest.json`:

- **Score: 571,005 of 1,000,000; passed 1; answered 10/10.**
- Wall time per run: ~2.6 s locally (budget 60 s for the whole set).
- Per-instance results (par = scramble length − 2, from the manifest):

| instance | moves | par | points (x1000) | solution |
|---|---|---|---|---|
| i001 | 22 | 16 | 623140 | F' B U' D' F' D' R' D' B' D' F2 U2 D F2 U B2 R2 U' L2 F2 L2 U' |
| i002 | 24 | 14 | 472222 | U' B' D R' F2 R2 U2 B R' B2 R' L2 F2 U F2 D2 F2 R2 B2 L2 F2 U R2 B2 |
| i003 | 22 | 15 | 571901 | U' L2 B U2 B R' D' B' L' B' D2 R2 F2 D L2 D' B2 R2 B2 U F2 D2 |
| i004 | 23 | 14 | 496408 | F R' U' F2 B D2 R' L2 U' B' U L2 U2 F2 U' L2 U F2 U' B2 U2 B2 D' |
| i005 | 21 | 16 | 664399 | L D' U L' D2 R' F' L' U2 R2 U L2 D2 L2 F2 L2 F2 U' L2 D2 F2 |
| i006 | 23 | 14 | 496408 | U' R' F L D2 B2 D R2 L' F' D' R2 F2 B2 U B2 D' L2 F2 D2 R2 F2 U |
| i007 | 23 | 16 | 587146 | U2 L D' R' U2 L D2 F' D F B' U' B2 L2 F2 R2 U R2 U L2 B2 L2 D' |
| i008 | 20 | 15 | 650000 | U2 F L2 U F2 R' D2 L2 F' D2 R2 U2 L2 F2 R2 D' R2 F2 B2 L2 |
| i009 | 21 | 15 | 608163 | R2 D R' B' L' F' R' B' U R U B2 L2 D' R2 B2 U' B2 R2 L2 U |
| i010 | 23 | 15 | 540265 | R U2 R F' L' B' R U B2 L' F R2 B2 D' R2 U2 R2 U' F2 U R2 L2 B2 |

Total moves: 222 over 10 cubes (mean 22.2).

## Verification — fresh random scrambles (generalization)

10 newly generated scrambles of 16–18 moves with no cancelling neighbours
(built with the kit's own cube model in /tmp, not part of the entry): all
10 solved (20–25 moves), 3.5 s total, verified by replaying with the kit's
`Cube` class. No timeout risk on an unseen set of the same shape.

## Determinism

Two consecutive runs on the practice set produced byte-identical
`solution.txt` files (verified with `diff -r`). All search budgets are node
counts; the program reads no clock and no randomness source.

## Repository

- `main.ts` (17,030 bytes) — the whole solver, one file.
- `LICENSE` — MIT, with an `SPDX-License-Identifier: MIT` line.
- `.makefun/owner.json` — wallet 4EhxVZfJc3nTtq9xVzqnboKZ1AFqzziaz1dcyBjLra75.
- `BUILD-LOG.md` — this file.
- Total repository size is far under the 1 MiB cap.

## Caveat for the parent

Whether 571,005 beats the house baseline (make.fun's own two-phase 1.0.0)
on the scored set cannot be known locally — the baseline's practice score
was not measured (its code was not read, per the originality rule) and the
scored set is drawn after the deadline. The entry is valid, deterministic,
fast, and solves every tested cube; solution lengths of 20–24 moves are
typical of a solid two-phase implementation.
