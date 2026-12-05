# Sets: an effort at failure (RIR 0, RPE 10) is exact

- **Date:** 2026-12-05
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Sets screen); TODO in `TODOs.md`
  ("0 RIRs should be assumed errorless")

## Context

A set's effort gets its default Δ from the digits, like a measure. A typed RIR "0" already got Δ 0, because a typed 0
is exact ([typed-zero-exact](2026-11-23-typed-zero-exact.md)). But RPE 10, which is RIR 0 (no reps left), got ±1 from
its digits.

## Decision

`autoDelta` (exercise.js): a blank Δ for an effort at failure is 0, i.e. RIR 0 or RPE 10 ("10.0" too). The effort row
carries its scale (`setRows`: `effort`). Any other effort is still from the digits. A typed Δ is kept as typed. Android
gets this through core.js (`setEditor`'s placeholder, `saveSet`).

## Verification

In Chromium, `autoDelta`: RIR 0 → 0, RIR 1 → 1, RIR 9.5 → 0.1. RPE 10 and RPE "10.0" → 0, RPE 9.5 → 0.1. Reps stay
exact; kg is from the digits. `readSet` of RPE "10" gives `delta: 0, auto: true`.
