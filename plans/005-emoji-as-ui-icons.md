# 005 — Emoji used as interface icons in controls, status, tabs and headings

**Blocking status:** `REQUIRES-APPROVAL` (two legitimate routes + one scope question, see Decision). Not `TOUCHES-DS` under route A; route B adds a dependency and a new icon convention, which is a DS change.

Canon `public-2026.11.06-1` (checksum `2ff9cedd3abd8868acb8ea7c4fffa3b32cd6ed6971788ad3aca4a1a8d19ab78f`). Rule ST-11 "Emoji are content, not interface icons" (hard, judgement): "An emoji in the place of an interface icon, in navigation, buttons, list markers, feature lists or status, is a finding, in a playful style too." Related: ST-1 (icons from one set) for route B.

## Decision (owner closes this before Step 1)

The project has no icon set (no icon package, no sprite; only the Kakao glyph in `LoginButton.tsx`). Every emoji below is standing in for an icon.

- **Route A — remove the emoji, keep the words (recommended).** Every label below already says what it does ("다시 추첨", "음소거", "오픈/닫힘" with green/red text). Zero dependencies, smallest diff. Tradeoff: the host screen gets plainer; nothing replaces the visual cue.
- **Route B — adopt one icon set** (e.g. `lucide-react`) and swap each emoji for the matching icon at the text's size and stroke. Tradeoff: new dependency, an icon convention to maintain, ~18 call sites now and every future button.

**Scope question:** the projector "celebration" emoji are left OUT of this plan on purpose, because at a party show they can read as content: medals `🥇🥈🥉` as rank markers (`src/app/dashboard/Dashboard.tsx:133`, `src/app/EventScreen.tsx:142`, `src/components/TugBracket.tsx:87`), trophies `🏆` (`Dashboard.tsx:160`, `EventScreen.tsx:163`, `TugBracket.tsx:80`), crown `👑` (`TugResults.tsx:76`), bonus overlay `🎉/📉` (`BonusOverlay.tsx:47`), and player-facing message copy in `RelayPlay.tsx`, `WaitingForTeam.tsx`, `WelcomeLive.tsx`. Strictly, ST-11 counts medals-as-list-markers as a finding too. Owner: confirm they stay, or extend this plan to them.

## Problem (in scope)

| file:line (under `src/`) | current | kind |
|---|---|---|
| `app/dashboard/SoundControl.tsx:22` | `🔊 사운드 켜기` | button |
| `app/dashboard/SoundControl.tsx:28` | `"🔇 음소거"` / `` `🔊 ${settings.volume}%…` `` | button |
| `app/host/SoundPanel.tsx:62` | `"🔇 음소거 중"` / `"🔊 음소거"` | button |
| `app/host/HostPanel.tsx:86` | `"🟢 오픈"` / `"🔴 닫힘"` | status (already coloured emerald/red) |
| `app/host/BonusPanel.tsx:69` | `👏 응원 점수` | heading |
| `app/host/RelayPanel.tsx:179` | `🎲 다시 추첨` | button |
| `app/host/RelayPanel.tsx:219` | `"💡 1단계 · 글자 수"` | button |
| `app/host/RelayPanel.tsx:229` | `` `💡 2단계 · 첫 글자 (…)` `` | button |
| `app/host/RelayPanel.tsx:237` | `⏭ 다음 사람으로 넘기기 (접속이 끊겼을 때)` | button |
| `app/host/Roster.tsx:187` | `` `🎲 남은 인원 랜덤 배정…` `` | button |
| `app/host/TugBracketPanel.tsx:74` | `🎲 랜덤 추첨` | button |
| `app/host/admin/AdminTab.tsx:28` | `⚠ 행사 중에는 사용하지 마세요. …` | alert status (already `role="alert"`, red) |
| `app/leaderboard/LeaderboardView.tsx:38` | `label: "🏆 팀 종합"` | tab |
| `components/TeamSummary.tsx:79` | `👏 응원 점수` | table row header |
| `components/TeamSummary.tsx:120` | `👏 응원 점수 내역` | heading |
| `components/TugResults.tsx:135` | `⚡ 파워 클리커 TOP {limit}` | heading |
| `components/RelayResults.tsx:47` | `🎨 오늘의 명작` | heading |
| `components/DrawReveal.tsx:75` | `🎲 대진 추첨` | heading |

Keep `✓` (U+2713) in `RelayPanel.tsx:219/229` and the `◀ ▶` arrows in `HostPanel.tsx:117/124`, `OnlineSummary.tsx:51`: they are text glyphs, not emoji.

## Target (route A)

Each string loses its emoji and the single space after it; nothing else changes. Examples:
- `"🟢 오픈"` → `"오픈"`, `"🔴 닫힘"` → `"닫힘"`
- `` `🔊 ${settings.volume}%…` `` → `` `볼륨 ${settings.volume}%…` `` (a bare percentage would not say what it is)
- `🔊 사운드 켜기` → `사운드 켜기`
- `"🔊 음소거"` (SoundPanel, the un-muted button label) → `"음소거"`
- `⚠ 행사 중에는…` → `행사 중에는…`

(Route B target, if chosen: one `lucide-react` icon per row, `aria-hidden`, `size-[1em]`, `strokeWidth` matched to the label's weight per KR-11; the owner's choice of package must be recorded in this file before execution.)

## Repo conventions

Labels are plain Korean strings inside JSX/template literals; state is already carried by colour classes (`HostPanel.tsx:85` `entryOpen ? "text-emerald-300" : "text-red-300"`).

## Steps (route A)

1. For each row in the Problem table, open the file at that line and delete the emoji character plus the one space that follows it. For `SoundControl.tsx:28`, replace `` `🔊 ${settings.volume}% `` with `` `볼륨 ${settings.volume}% `` (keep the rest of the template literal).
2. Run the check below; it must print only lines from the out-of-scope files named in the Decision:
   ```
   node -e 'const fs=require("fs"),p=require("path");const re=/\p{Extended_Pictographic}/u;(function w(d){for(const f of fs.readdirSync(d)){const q=p.join(d,f);if(fs.statSync(q).isDirectory())w(q);else if(/\.tsx?$/.test(f))fs.readFileSync(q,"utf8").split("\n").forEach((l,i)=>{if(re.test(l))console.log(q+":"+(i+1))})}})("src")'
   ```
3. Run `npm run typecheck`.

## Scope bounds

- Do not touch the out-of-scope celebration and message emoji listed in the Decision unless the owner extends scope.
- Do not change button sizes, colours or `aria-*` attributes.
- Do not edit code comments containing emoji (e.g. `RelayBoard.tsx:18`).

## Verification

- Requirement → evidence: step 2 output lists only out-of-scope files.
- Rendered: screenshot `/host` (entry status open and closed, sound panel muted and not), `/host` relay controls, `/host/admin` alert, `/leaderboard` tabs, and `/dashboard` relay results + tug results. Each control must still be identifiable by its label alone; no button changes width enough to wrap.
