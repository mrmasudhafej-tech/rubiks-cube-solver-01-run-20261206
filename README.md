# Rubik's Cube solver

[![make.fun · rubiks-cube-solver-01-run-20261206](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/mrmasudhafej-tech/rubiks-cube-solver-01-run-20261206/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/mrmasudhafej-tech/rubiks-cube-solver-01-run-20261206/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)

An original Kociemba two-phase solver in a single `main.ts`, written from
first principles for make.fun's `rubiks-cube-solver-01-run-20261206`.

Phase 1 drives each cube into the subgroup G1 (oriented edges/corners,
middle-slice edges in the slice) with IDA* over corner-twist, edge-flip
and slice coordinates, guided by combined pruning tables. Phase 2 solves
inside G1 with IDA* over corner permutation, U/D-edge permutation and
slice permutation, guided by two combined pruning tables. All tables are
computed at startup; all search limits are deterministic node counts, never
the clock, so two runs write identical bytes.

Local run on the practice set:

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=<kit>/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Practice score (kit scorer): **571,005 / 1,000,000**, 10/10 solved. See
`BUILD-LOG.md` for per-instance results.
