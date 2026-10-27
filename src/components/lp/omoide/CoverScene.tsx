"use client";

// Palette definitions for shelf book covers. Ported from the handoff
// (components/shelf-scene.jsx). Per-book cover illustrations now live under
// public/lp/covers/books/ (see scripts/generate-lp-shelf-book-covers.mjs).

// [bg-from, bg-to, paper, accent, title-color]
export const COVER_PALETTES: string[][] = [
  ["oklch(0.62 0.13 28)", "oklch(0.45 0.10 25)", "oklch(0.95 0.04 80)", "oklch(0.85 0.13 90)", "#fff"],
  ["oklch(0.58 0.12 150)", "oklch(0.36 0.08 160)", "oklch(0.93 0.05 90)", "oklch(0.80 0.14 80)", "#fff"],
  ["oklch(0.74 0.10 80)", "oklch(0.52 0.10 60)", "oklch(0.96 0.03 80)", "oklch(0.50 0.13 20)", "#26211a"],
  ["oklch(0.40 0.06 240)", "oklch(0.25 0.05 250)", "oklch(0.92 0.04 80)", "oklch(0.80 0.14 80)", "#fff"],
  ["oklch(0.58 0.10 20)", "oklch(0.32 0.06 12)", "oklch(0.95 0.03 70)", "oklch(0.85 0.13 90)", "#fff"],
  ["oklch(0.45 0.13 280)", "oklch(0.28 0.10 290)", "oklch(0.93 0.04 80)", "oklch(0.85 0.14 95)", "#fff"],
  ["oklch(0.70 0.13 60)", "oklch(0.50 0.12 40)", "oklch(0.96 0.03 75)", "oklch(0.30 0.05 15)", "#26211a"],
  ["oklch(0.50 0.10 200)", "oklch(0.30 0.08 215)", "oklch(0.92 0.04 80)", "oklch(0.85 0.13 90)", "#fff"],
  ["oklch(0.65 0.12 350)", "oklch(0.42 0.10 350)", "oklch(0.95 0.03 80)", "oklch(0.85 0.14 85)", "#fff"],
  ["oklch(0.55 0.10 140)", "oklch(0.32 0.06 150)", "oklch(0.95 0.04 80)", "oklch(0.85 0.13 85)", "#fff"],
];
