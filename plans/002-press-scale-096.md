# 002 — Press feedback squeezes to 0.98 / 0.95 instead of 0.96

**Blocking status:** `TOUCHES-DS` (`src/app/globals.css` `@utility btn`). Not `REQUIRES-APPROVAL`.

Canon `public-2026.11.06-1` (checksum `2ff9cedd3abd8868acb8ea7c4fffa3b32cd6ed6971788ad3aca4a1a8d19ab78f`). Rule KR-10 "Press feedback scales to exactly 0.96" (hard, judgement). Source: UNSLOP, credit Jakub Krehel.

## Problem

The DS button utility and twelve hand-rolled buttons use two different press scales, neither 0.96:

```css
/* src/app/globals.css:122-124 */
  &:active {
    transform: scale(0.98);
  }
```

`active:scale-[0.98]`:
```
src/app/admin/ResetPanel.tsx:62
src/app/confirm-name/NameForm.tsx:32
src/app/host/EventInfoPanel.tsx:100
src/app/host/HostPanel.tsx:69
src/app/host/HostPanel.tsx:94
src/app/host/RelayPanel.tsx:30
src/app/host/Roster.tsx:185
src/app/login/LoginButton.tsx:9
src/components/EventInfoCard.tsx:86
src/games/stopwatch-777/Stopwatch.tsx:260
```
`active:scale-95`:
```
src/app/host/BonusPanel.tsx:65
src/components/EventInfoCard.tsx:63
```

## Target

- `globals.css`: `transform: scale(0.96);`
- Every class above: `active:scale-96` (Tailwind v4 accepts any integer percentage: `scale-96` = `scale: 96%`).

## Repo conventions

Press feedback is a Tailwind `active:` class next to `transition` on the button, e.g. `src/app/host/Roster.tsx:185` `"… transition active:scale-[0.98] disabled:opacity-30"`.

## Steps

1. In `src/app/globals.css`, inside `@utility btn`, change `transform: scale(0.98);` to `transform: scale(0.96);`.
2. In each file:line under `active:scale-[0.98]`, replace `active:scale-[0.98]` with `active:scale-96`.
3. In each file:line under `active:scale-95`, replace `active:scale-95` with `active:scale-96`.
4. Run `grep -rnE "active:scale-(\[0\.98\]|95)|scale\(0\.98\)" src` — it must print nothing.
5. Run `npm run lint`.

## Scope bounds

- Do NOT touch `src/games/tug-of-war/TugPad.tsx:31` (`scale(0.92)` + brightness flash): it is the game's tap-mashing feedback, a deliberate game effect, not a UI button press.
- Do not change transition durations, padding, radius, or migrate buttons to the `btn` utility.

## Verification

- Requirement → evidence: the grep in step 4 is empty.
- Rendered: in `npm run dev`, press and hold the "입장하기" button on `/welcome` (uses `btn`) and the stage buttons on `/host`; in devtools the computed `scale`/`transform` while `:active` is `0.96`.
- Behaviour: buttons still fire on click; disabled buttons do not scale differently from before (they had no special rule).
