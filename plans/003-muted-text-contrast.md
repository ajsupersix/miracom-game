# 003 — Placeholder and "used/skipped" text below WCAG contrast

**Blocking status:** none. Not `REQUIRES-APPROVAL`, not `TOUCHES-DS`.

Canon `public-2026.11.06-1` (checksum `2ff9cedd3abd8868acb8ea7c4fffa3b32cd6ed6971788ad3aca4a1a8d19ab78f`). Rule DEC-6 "Muted text needs a role and contrast" (hard, judgement).

## Problem

These muted states have a role (empty slot, TBD team, zero score, used/skipped item) but white at 30–40 % on navy `#0a1633` measures about 2.7:1 (/30), 3.2:1 (/35) and 3.9:1 (/40) — under 4.5:1 for regular text and, for /30, under 3:1 even for large text. On a `surface` card the background is lighter, so the real ratio is lower still. People read these values (e.g. "미정" = which team is undecided).

```
src/app/dashboard/Board.tsx:83          className="mt-6 text-[40px] text-white/30"
src/app/dashboard/RelayBoard.tsx:89     "text-white/30 line-through"
src/app/host/RelayPanel.tsx:477         word.used ? "text-white/40 line-through" : ""
src/app/host/RelayPanel.tsx:479         className="ml-1 text-xs text-white/40"
src/components/TeamSummary.tsx:67       revealed ? "" : "text-white/30"
src/components/TeamSummary.tsx:85       … === 0 ? "text-white/30" : ""
src/components/TeamSummary.tsx:146      … === 0 ? "text-white/30" : ""
src/components/TugBracket.tsx:74        className="truncate text-white/35"
src/components/TugScene.tsx:141         className="text-[4.5cqw] font-bold text-white/40"
```

## Target

Replace `text-white/30`, `text-white/35`, `text-white/40` on exactly these lines with `text-white/55` (≈ 6:1 on navy, ≈ 5:1 on `surface`). The line-through on used/skipped items already carries the state, so the lighter dimming is not needed to show it.

## Repo conventions

`/55` is already the project's muted-placeholder step: `src/components/ProverbHint.tsx:25` `ch === "○" ? "text-white/55" : "text-gold"`.

## Steps

1. On each file:line listed above, replace the `text-white/30`, `text-white/35` or `text-white/40` class with `text-white/55`. Change nothing else.
2. Run `grep -rnE "text-white/(30|35|40)\b" src` — it must print nothing.

## Scope bounds

- Do not change `text-white/65`, `/70`, `/80` anywhere (they already pass).
- Do not remove the `line-through` classes.
- Do not touch disabled-state `opacity-*` on buttons (inactive controls are exempt).

## Verification

- Requirement → evidence: grep in step 2 is empty.
- Rendered: screenshot `/dashboard` team summary before any score is revealed (TeamSummary zeros/unrevealed cells), the tug bracket with an undecided slot ("미정"), and the host relay word list with a used word. Each muted value must stay visibly secondary to the normal white values next to it but readable from a distance; measure one with a contrast checker on the actual rendered background (≥ 4.5:1).
