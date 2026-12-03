# 004 — Developer note ("데이터베이스(stages)") shown on the host screen

**Blocking status:** none. Not `REQUIRES-APPROVAL`, not `TOUCHES-DS`.

Canon `public-2026.11.06-1` (checksum `2ff9cedd3abd8868acb8ea7c4fffa3b32cd6ed6971788ad3aca4a1a8d19ab78f`). Rule XP-33 "No placeholder or service text in production" (hard, judgement): notes for developers must not reach the visible interface.

## Problem

`src/app/host/games/GamesTab.tsx:79`:

```tsx
<p className="text-sm text-white/65">순서는 데이터베이스(stages)에서 정합니다. 진행 중에는 진행 탭에서 이전/다음으로 이동하세요.</p>
```

The first sentence names a database table. The host (event MC) cannot act on it; it is an implementation note.

## Target

```tsx
<p className="text-sm text-white/65">진행 중에는 진행 탭에서 이전/다음으로 이동하세요.</p>
```

## Repo conventions

Sibling helper notes in the same file give the operator an action only, e.g. line 85: `진행 탭의 응원 점수에서 쓰는 목록입니다.`

## Steps

1. In `src/app/host/games/GamesTab.tsx`, delete the text `순서는 데이터베이스(stages)에서 정합니다. ` (including the trailing space) from the `<p>` on line 79.
2. Run `grep -rn "데이터베이스" src --include=*.tsx` — it must print nothing.

## Scope bounds

Change only that sentence. Do not touch the code comment on line 15 or any `.ts` comments.

## Verification

Open `/host/games`, choose the "공통" tab, and confirm the 스테이지 순서 section ends with "진행 중에는 진행 탭에서 이전/다음으로 이동하세요."
