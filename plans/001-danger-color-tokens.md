# 001 — Danger red has no token: 9 palette steps hardwired across 25 files

**Blocking status:** `TOUCHES-DS` (`src/app/globals.css` `@theme` block and the `btn-danger` utility). Not `REQUIRES-APPROVAL`.

Canon `public-2026.11.06-1` (checksum `2ff9cedd3abd8868acb8ea7c4fffa3b32cd6ed6971788ad3aca4a1a8d19ab78f`). Rules: detector B-2 (palette class instead of token) + DS-2a (`#dc2626` in a token file), canon US-004 (fix at the source). Status: detector finding, judgement-verified. Detector: unslop 1.0.3 `scripts/detect.mjs`.

## Problem

The theme (`src/app/globals.css:4-11`) defines brand, ink, navy, gold, silver, bronze — but no error/danger colour. Every error message, destructive button, "live" badge and low-time bar picks its own Tailwind red step (`red-200/300/400/500/600/900`). The only DS danger primitive, `btn-danger`, uses a raw hex and is not used anywhere:

```css
/* src/app/globals.css:154-157 */
@utility btn-danger {
  background-color: #dc2626;
  color: #fff;
}
```

Instances (all semantic danger: errors, destructive actions, "live" badge, time running out):

```
app/EventScreen.tsx:40            bg-red-900/60
app/admin/ResetPanel.tsx:22       bg-red-600
app/admin/ResetPanel.tsx:69       text-red-300
app/admin/TeamPanel.tsx:16        text-red-300
app/confirm-name/NameForm.tsx:26  text-red-300
app/dashboard/Dashboard.tsx:76    text-red-300
app/dashboard/RelayBoard.tsx:72   text-red-300
app/dashboard/RelayBoard.tsx:118  text-red-300
app/dashboard/RelayBoard.tsx:120  bg-red-400
app/dashboard/RelayBoard.tsx:172  text-red-300
app/host/BonusPanel.tsx:113       text-red-300
app/host/BonusPanel.tsx:148       text-red-300
app/host/BonusPanel.tsx:174       border-red-400/60 text-red-300
app/host/EventInfoPanel.tsx:96    aria-[invalid=true]:border-red-400   (keep the prefix)
app/host/EventInfoPanel.tsx:104   text-red-300
app/host/HostPanel.tsx:79         bg-red-500/10 ring-red-400
app/host/HostPanel.tsx:85         text-red-300
app/host/HostPanel.tsx:95         border-red-400 text-red-200
app/host/HostPanel.tsx:106        bg-red-600
app/host/HostPanel.tsx:141        text-red-300
app/host/RelayPanel.tsx:110       bg-red-500/10 border-red-400/60 text-red-200
app/host/RelayPanel.tsx:243       bg-red-600
app/host/RelayPanel.tsx:246       border-red-400 text-red-200
app/host/RelayPanel.tsx:496       border-red-400/60 text-red-300
app/host/Roster.tsx:145,190,204,207  text-red-300
app/host/SoundPanel.tsx:73        text-red-300
app/host/TeamSettings.tsx:70      text-red-300
app/host/TugBracketPanel.tsx:59   text-red-300
app/host/TugBracketPanel.tsx:107  text-red-300
app/host/TugBracketPanel.tsx:119  border-red-500/60 text-red-300
app/host/admin/AdminTab.tsx:27    bg-red-500/15 ring-red-400 text-red-200
app/host/admin/AdminTab.tsx:45    border-red-500 text-red-300
app/leaderboard/LeaderboardView.tsx:101  text-red-300
app/login/LoginButton.tsx:49      text-red-300
app/login/page.tsx:17             text-red-300
components/GameTabs.tsx:30        bg-red-600
components/RelayResults.tsx:65    text-red-300
games/relay-draw/RelayPlay.tsx:56   text-red-300
games/relay-draw/RelayPlay.tsx:194  bg-red-400
games/stopwatch-777/Stopwatch.tsx:203,209  text-red-300
```
(all paths under `src/`)

## Target

Three role tokens, each equal to the step already used most for that role, so the common case renders identically:

| Token | Value (Tailwind v4 step it equals) | Role |
|---|---|---|
| `--color-danger` | `oklch(80.8% 0.114 19.571)` (red-300) | text |
| `--color-danger-line` | `oklch(70.4% 0.191 22.216)` (red-400) | borders, rings, progress bars |
| `--color-danger-fill` | `oklch(57.7% 0.245 27.325)` (red-600) | solid fills and tinted backgrounds |

Class mapping (keep any variant prefix such as `invalid:` / `focus:` and any `/NN` opacity suffix exactly as it is):

| Before | After |
|---|---|
| `text-red-300`, `text-red-200` | `text-danger` |
| `border-red-400`, `border-red-500`, `ring-red-400` | `border-danger-line`, `border-danger-line`, `ring-danger-line` |
| `bg-red-400` | `bg-danger-line` |
| `bg-red-600` | `bg-danger-fill` |
| `bg-red-500/10`, `bg-red-500/15` | `bg-danger-fill/10`, `bg-danger-fill/15` |
| `bg-red-900/60` | `bg-danger-fill/30` |

## Repo conventions

Colours are added to the `@theme` block in `src/app/globals.css` and used as Tailwind utilities by name, e.g. `--color-gold: #e5c07b;` → `text-gold`, `border-gold/60` (`src/components/EventInfoCard.tsx:63`).

## Steps

1. In `src/app/globals.css`, inside the first `@theme { … }` block, after the `--color-bronze` line, add:
   ```css
     --color-danger: oklch(80.8% 0.114 19.571); /* 오류·경고 글자 */
     --color-danger-line: oklch(70.4% 0.191 22.216); /* 오류 테두리·진행 막대 */
     --color-danger-fill: oklch(57.7% 0.245 27.325); /* 위험 버튼·배지 배경 */
   ```
2. In the same file, change `@utility btn-danger` to:
   ```css
   @utility btn-danger {
     background-color: var(--color-danger-fill);
     color: #fff;
   }
   ```
3. For every line in the Problem list, replace each red class with its mapped class from the Target table. Change nothing else on the line.
4. Run `grep -rnE "(bg|border|ring|text)-red-[0-9]" src` — it must print nothing.
5. Run `npm run typecheck` and `npm run lint`.

## Scope bounds

- Do not touch `src/lib/relay.ts` canvas colours, team colours (`src/lib/teams*`), `emerald` classes, or any non-red class.
- Do not restructure components or replace inline buttons with `btn`/`btn-danger`.
- Do not change the gold/brand tokens.

## Verification

- Requirement → evidence: `grep` in step 4 is empty; the three tokens exist in `@theme`.
- Rendered styles: with `npm run dev`, take screenshots before and after of `/host` (진행 tab, with entry open so the red "닫기" outline button and the "종료" fill button show), `/host/admin` (alert banner), `/login` with a forced error, and the relay timer bar at under 30% on `/dashboard`. Text and red-400/red-600 elements must look identical; expected small shifts only where the mapping changed the step: `text-red-200` (slightly darker), `border-red-500` (slightly lighter), `bg-red-500/*` tints (slightly deeper), `bg-red-900/60` banner on `src/app/EventScreen.tsx:40` (check it still reads as a dark red bar with white text ≥ 4.5:1).
- Uncovered: the stopwatch error text and relay player foul states need a live game to render; check them by reading the diff.
