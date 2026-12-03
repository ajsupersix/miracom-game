# unslop plans

Audit 2026-12-03 · canon `public-2026.11.06-1` · checksum `2ff9cedd3abd8868acb8ea7c4fffa3b32cd6ed6971788ad3aca4a1a8d19ab78f` · remote (oleg.design) · topics: copy, interface, process · detector unslop 1.0.3 (no canon bindings: detector hits are reported as detector findings, every canon rule was applied as judgement).

Run one plan at a time with `unslop execute plans/NNN-….md`. Design-system plans first.

| Order | Plan | Rule | Severity | Flags | Status | Commit |
|---|---|---|---|---|---|---|
| 1 | [001-danger-color-tokens](001-danger-color-tokens.md) | B-2 / DS-2a / US-004 | high | TOUCHES-DS | done | c73a4b6 |
| 2 | [002-press-scale-096](002-press-scale-096.md) | KR-10 | low | TOUCHES-DS | done | c73a4b6 |
| 3 | [003-muted-text-contrast](003-muted-text-contrast.md) | DEC-6 | medium | — | done | c73a4b6 |
| 4 | [004-host-db-note](004-host-db-note.md) | XP-33 | low | — | done | c73a4b6 |
| 5 | [005-emoji-as-ui-icons](005-emoji-as-ui-icons.md) | ST-11 | medium | REQUIRES-APPROVAL | done (route A) | c73a4b6 |

Owner decision for 005 (2026-12-03): route A, remove the emoji and keep the labels. The projector celebration emoji (medals, trophies, crown, bonus overlay) and the player message copy stay as they are.

Verified so far: typecheck, lint and tests (159) pass; grep checks in each plan come back empty. Not verified yet: rendered screens, including whether Tailwind generates the new `danger-*` and `scale-96` utilities, and the small red shade shifts listed in 001.
