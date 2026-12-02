-- 릴레이 그림 퀴즈. 0013_tug_20s.sql 다음에 SQL Editor에서 한 번 실행합니다.
--
-- 제시어 비밀 유지: 단어·라운드 테이블은 클라이언트가 직접 읽지 못한다. 단어는 rr_state()가
-- "그리는 팀원"에게만, 판정 후에는 모두에게 돌려주고, 호스트는 host_rr_secret()으로 본다.
-- 실시간: 상태 변화는 서버가 'rr' 채널로 방송(단어 없음), 그림은 그리는 사람이 'rr-draw:<라운드>'로 방송한다.
-- 시간 진행: 시작할 때 모든 차례의 시작·종료 시각을 한 번에 정해 저장한다. 별도 타이머는 없다.

-- ── 테이블 ────────────────────────────────────────────────

create table public.rr_words (
  id uuid primary key default gen_random_uuid(),
  word text not null unique check (char_length(word) between 1 and 20),
  difficulty text not null default 'easy' check (difficulty in ('easy', 'normal')),
  created_at timestamptz not null default clock_timestamp()
);

create table public.rr_settings (
  id boolean primary key default true check (id),
  draw_seconds int not null default 10 check (draw_seconds between 3 and 60),
  answer_seconds int not null default 10 check (answer_seconds between 3 and 60),
  rounds_per_team int not null default 2 check (rounds_per_team between 1 and 10),
  points int not null default 25 check (points between 0 and 1000),
  -- 차수(1, 2, …)별 난이도. 모든 팀이 같은 차수에는 같은 난이도에서 뽑힌다. 배열이 짧으면 마지막 값을 쓴다.
  round_difficulty text[] not null default '{easy,normal}'
);
insert into public.rr_settings default values;

create table public.rr_rounds (
  id uuid primary key default gen_random_uuid(),
  stage_id text not null references public.stages (id) on delete cascade,
  team text not null references public.teams (id),
  round_no int not null,
  difficulty text not null,
  status text not null default 'ready' check (status in ('ready', 'running', 'done', 'cancelled')),
  guesser_id uuid references public.profiles (id) on delete set null,
  word_id uuid not null references public.rr_words (id),
  rejected uuid[] not null default '{}',     -- "다른 단어"로 버린 단어 (이 라운드에서만 제외)
  draw_s int not null,
  answer_s int not null,
  announce_at timestamptz,                    -- 룰렛 연출이 끝나 정답자·순서를 공개하는 시각
  starts_at timestamptz,                      -- 첫 차례 시작 (카운트다운 뒤)
  answer_starts_at timestamptz,
  answer_ends_at timestamptz,
  result text check (result in ('correct', 'wrong', 'foul', 'skipped')),
  points int not null default 0,
  version bigint not null default 1,
  created_at timestamptz not null default clock_timestamp()
);
-- 한 번에 한 라운드만 진행한다.
create unique index rr_one_active on public.rr_rounds ((true)) where status in ('ready', 'running');

create table public.rr_turns (
  round_id uuid not null references public.rr_rounds (id) on delete cascade,
  seq int not null,
  user_id uuid references public.profiles (id) on delete set null,
  starts_at timestamptz,
  ends_at timestamptz,
  status text not null default 'planned' check (status in ('planned', 'skipped')),
  strokes jsonb not null default '[]',        -- [{id, pts: [[x, y], ...]}], 좌표는 캔버스 크기 대비 0~1
  primary key (round_id, seq)
);

alter table public.rr_words enable row level security;
alter table public.rr_settings enable row level security;
alter table public.rr_rounds enable row level security;
alter table public.rr_turns enable row level security;
revoke all on public.rr_words, public.rr_settings, public.rr_rounds, public.rr_turns from anon, authenticated;

insert into public.rr_words (word, difficulty)
select w, 'easy' from unnest(array['사과', '고양이', '자동차', '눈사람', '선물', '케이크', '별', '우산', '산타', '크리스마스트리']) w;
insert into public.rr_words (word, difficulty)
select w, 'normal' from unnest(array['루돌프', '샴페인', '스키', '벽난로', '썰매', '카메라', '노래방', '마라톤', '해바라기', '비행기']) w;

-- ── 게임·스테이지 등록 ─────────────────────────────────────

insert into public.games (id, title, description, max_attempts, target_value, config, mode, sort_order)
values ('relay-draw', '릴레이 그림 퀴즈', '앞사람의 그림에 이어 그려 제시어를 맞혀 보세요.', 1, 0, '{"engine": "relay"}', 'team', 3);
insert into public.stages (id, kind, game_id, title, sort_order)
values ('relay-draw', 'game', 'relay-draw', '릴레이 그림 퀴즈', 35);

-- ── 내부 함수 ─────────────────────────────────────────────

create function public.rr_broadcast(p_round_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform realtime.send(
    payload => jsonb_build_object('round_id', p_round_id,
                                  'version', (select r.version from public.rr_rounds r where r.id = p_round_id)),
    event => 'state', topic => 'rr', private => true);
exception when others then
  raise warning 'rr broadcast failed: %', sqlerrm;
end $$;

create function public.rr_stage_id()
returns text
language sql stable security definer set search_path = ''
as $$
  select s.id from public.stages s join public.games g on g.id = s.game_id
   where g.config ->> 'engine' = 'relay' limit 1;
$$;

-- 난이도에 맞는, 아직 쓰지 않은 단어를 무작위로 하나 고른다.
create function public.rr_pick_word(p_difficulty text, p_exclude uuid[])
returns uuid
language sql volatile security definer set search_path = ''
as $$
  select w.id from public.rr_words w
   where w.difficulty = p_difficulty
     and w.id <> all (p_exclude)
     and not exists (select 1 from public.rr_rounds r where r.word_id = w.id and r.status <> 'cancelled')
   order by random() limit 1;
$$;

-- 이 팀의 접속 중인 팀원으로 정답자 1명과 그리기 순서를 정한다. (정답자는 순서에서 제외)
create function public.rr_assign(p_round_id uuid, p_team text, p_online uuid[])
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_ids uuid[];
  v_guesser uuid;
begin
  select coalesce(array_agg(x.id order by random()), '{}') into v_ids
    from (select p.id from public.profiles p
           where p.id = any (coalesce(p_online, '{}')) and public.team_of(p.id) = p_team) x;
  if coalesce(array_length(v_ids, 1), 0) < 2 then raise exception 'NOT_ENOUGH_PLAYERS'; end if;
  v_guesser := v_ids[1];
  update public.rr_rounds r
     set guesser_id = v_guesser, announce_at = clock_timestamp() + interval '5 seconds', version = r.version + 1
   where r.id = p_round_id;
  delete from public.rr_turns t where t.round_id = p_round_id;
  insert into public.rr_turns (round_id, seq, user_id)
  select p_round_id, row_number() over (order by random()), u
    from unnest(v_ids[2:]) u;
end $$;

-- 그림을 그릴 수 있는 사람인지. Realtime의 보내기 권한 검사에 쓴다.
create function public.rr_can_draw(p_topic text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case when p_topic ~ '^rr-draw:[0-9a-f-]{36}$' then
    exists (select 1 from public.rr_rounds r join public.rr_turns t on t.round_id = r.id
             where r.id = substr(p_topic, 9)::uuid and r.status = 'running' and t.user_id = auth.uid())
  else false end;
$$;

-- ── 실시간 권한 ────────────────────────────────────────────
-- 상태 방송은 DB만 보낼 수 있다. 그림 방송은 그 라운드의 그리기 멤버만 보낼 수 있고, 로그인한 누구나 볼 수 있다.

create policy "receive relay state" on realtime.messages for select to authenticated
using ((select realtime.topic()) = 'rr' and realtime.messages.extension = 'broadcast');

create policy "receive relay drawing" on realtime.messages for select to authenticated
using ((select realtime.topic()) like 'rr-draw:%' and realtime.messages.extension = 'broadcast');

create policy "send relay drawing" on realtime.messages for insert to authenticated
with check (
  (select realtime.topic()) like 'rr-draw:%' and realtime.messages.extension = 'broadcast'
  and public.rr_can_draw((select realtime.topic()))
);

-- ── 호스트 ───────────────────────────────────────────────

create function public.host_rr_prepare(p_team text, p_online uuid[])
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_stage text := public.rr_stage_id();
  v_set public.rr_settings;
  v_no int;
  v_diff text;
  v_word uuid;
  v_id uuid;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  perform pg_advisory_xact_lock(hashtextextended('relay', 0));
  if not exists (select 1 from public.event_state e where e.stage_id = v_stage and e.phase = 'live') then
    raise exception 'STAGE_NOT_LIVE';
  end if;
  if p_team is null or not exists (select 1 from public.teams t where t.id = p_team and t.active) then
    raise exception 'INVALID_TEAM';
  end if;
  if exists (select 1 from public.rr_rounds r where r.status in ('ready', 'running')) then
    raise exception 'ROUND_ACTIVE';
  end if;
  select * into v_set from public.rr_settings;
  select count(*) + 1 into v_no from public.rr_rounds r
   where r.stage_id = v_stage and r.team = p_team and r.status = 'done' and r.result <> 'skipped';
  if v_no > v_set.rounds_per_team then raise exception 'TEAM_FINISHED'; end if;
  v_diff := coalesce(v_set.round_difficulty[v_no], v_set.round_difficulty[array_length(v_set.round_difficulty, 1)]);
  v_word := public.rr_pick_word(v_diff, '{}');
  if v_word is null then raise exception 'NO_WORD'; end if;

  insert into public.rr_rounds (stage_id, team, round_no, difficulty, word_id, draw_s, answer_s)
  values (v_stage, p_team, v_no, v_diff, v_word, v_set.draw_seconds, v_set.answer_seconds)
  returning id into v_id;
  perform public.rr_assign(v_id, p_team, p_online);
  perform public.rr_broadcast(v_id);
  return v_id;
end $$;

-- 정답자와 그리기 순서를 다시 추첨한다. (시작 전에만)
create function public.host_rr_redraw(p_round_id uuid, p_online uuid[])
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_round public.rr_rounds;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  perform pg_advisory_xact_lock(hashtextextended('relay', 0));
  select * into v_round from public.rr_rounds r where r.id = p_round_id for update;
  if not found or v_round.status <> 'ready' then raise exception 'INVALID_ACTION'; end if;
  perform public.rr_assign(p_round_id, v_round.team, p_online);
  perform public.rr_broadcast(p_round_id);
end $$;

create function public.host_rr_other_word(p_round_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_round public.rr_rounds;
  v_word uuid;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  perform pg_advisory_xact_lock(hashtextextended('relay', 0));
  select * into v_round from public.rr_rounds r where r.id = p_round_id for update;
  if not found or v_round.status <> 'ready' then raise exception 'INVALID_ACTION'; end if;
  v_word := public.rr_pick_word(v_round.difficulty, v_round.rejected || v_round.word_id);
  if v_word is null then raise exception 'NO_WORD'; end if;
  update public.rr_rounds r
     set word_id = v_word, rejected = r.rejected || r.word_id, version = r.version + 1
   where r.id = p_round_id;
  perform public.rr_broadcast(p_round_id);
end $$;

-- 그리기 시작: 3-2-1 뒤 1번부터 차례대로, 모든 시각을 지금 정한다. 그리는 사람이 1명이면 시간이 2배.
create function public.host_rr_start(p_round_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_round public.rr_rounds;
  v_n int;
  v_each int;
  v_start timestamptz;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  perform pg_advisory_xact_lock(hashtextextended('relay', 0));
  select * into v_round from public.rr_rounds r where r.id = p_round_id for update;
  if not found or v_round.status <> 'ready' then raise exception 'INVALID_ACTION'; end if;
  select count(*) into v_n from public.rr_turns t where t.round_id = p_round_id;
  if v_n = 0 then raise exception 'NOT_ENOUGH_PLAYERS'; end if;
  v_each := v_round.draw_s * case when v_n = 1 then 2 else 1 end;
  v_start := clock_timestamp() + interval '4 seconds';   -- 전달 여유 1초 + 카운트다운 3초

  update public.rr_turns t
     set starts_at = v_start + make_interval(secs => (t.seq - 1) * v_each),
         ends_at = v_start + make_interval(secs => t.seq * v_each)
   where t.round_id = p_round_id;
  update public.rr_rounds r
     set status = 'running', starts_at = v_start,
         answer_starts_at = v_start + make_interval(secs => v_n * v_each),
         answer_ends_at = v_start + make_interval(secs => v_n * v_each + r.answer_s),
         version = r.version + 1
   where r.id = p_round_id;
  perform public.rr_broadcast(p_round_id);
end $$;

-- 접속이 끊긴 사람의 차례를 건너뛴다. 뒤 차례와 답변 시간이 그만큼 앞당겨진다.
create function public.host_rr_skip_turn(p_round_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_round public.rr_rounds;
  v_turn public.rr_turns;
  v_end timestamptz;
  v_delta interval;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  perform pg_advisory_xact_lock(hashtextextended('relay', 0));
  select * into v_round from public.rr_rounds r where r.id = p_round_id for update;
  if not found or v_round.status <> 'running' then raise exception 'INVALID_ACTION'; end if;
  select * into v_turn from public.rr_turns t
   where t.round_id = p_round_id and t.status = 'planned' and t.ends_at > clock_timestamp()
   order by t.seq limit 1;
  if not found then raise exception 'INVALID_ACTION'; end if;

  v_end := greatest(clock_timestamp(), v_turn.starts_at);
  v_delta := v_turn.ends_at - v_end;
  update public.rr_turns t set status = 'skipped', ends_at = v_end
   where t.round_id = p_round_id and t.seq = v_turn.seq;
  update public.rr_turns t set starts_at = t.starts_at - v_delta, ends_at = t.ends_at - v_delta
   where t.round_id = p_round_id and t.seq > v_turn.seq;
  update public.rr_rounds r
     set answer_starts_at = r.answer_starts_at - v_delta, answer_ends_at = r.answer_ends_at - v_delta,
         version = r.version + 1
   where r.id = p_round_id;
  perform public.rr_broadcast(p_round_id);
end $$;

-- 판정. correct=정답, wrong=오답, foul=반칙(0점), skipped=건너뛰기(점수 없음, 횟수에 세지 않음)
create function public.host_rr_judge(p_round_id uuid, p_result text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_round public.rr_rounds;
  v_points int;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_result is null or p_result not in ('correct', 'wrong', 'foul', 'skipped') then
    raise exception 'INVALID_RESULT';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('relay', 0));
  select * into v_round from public.rr_rounds r where r.id = p_round_id for update;
  if not found or v_round.status not in ('ready', 'running') then raise exception 'INVALID_ACTION'; end if;

  if v_round.status = 'ready' then
    -- 시작 전에는 건너뛰기만 가능하다. 아무도 보지 못한 단어는 다시 쓸 수 있도록 라운드를 취소한다.
    if p_result <> 'skipped' then raise exception 'INVALID_ACTION'; end if;
    update public.rr_rounds r set status = 'cancelled', version = r.version + 1 where r.id = p_round_id;
  else
    select s.points into v_points from public.rr_settings s;
    update public.rr_rounds r
       set status = 'done', result = p_result, version = r.version + 1,
           points = case when p_result = 'correct' then v_points else 0 end
     where r.id = p_round_id;
  end if;
  perform public.rr_broadcast(p_round_id);
end $$;

-- 호스트 전용: 제시어를 포함한 현재 라운드
create function public.host_rr_secret()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_round public.rr_rounds;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  select r.* into v_round from public.rr_rounds r join public.event_state e on e.stage_id = r.stage_id
   where r.status <> 'cancelled' order by r.created_at desc limit 1;
  if not found then return null; end if;
  return jsonb_build_object('round_id', v_round.id,
                            'word', (select w.word from public.rr_words w where w.id = v_round.word_id));
end $$;

-- 호스트 화면: 설정, 팀별 진행, 단어 현황
create function public.host_rr_overview()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  return jsonb_build_object(
    'settings', (select to_jsonb(s) - 'id' from public.rr_settings s),
    'stage_id', public.rr_stage_id(),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object(
               'team', t.id,
               'done', (select count(*) from public.rr_rounds r
                         where r.team = t.id and r.status = 'done' and r.result <> 'skipped'),
               'correct', (select count(*) from public.rr_rounds r where r.team = t.id and r.result = 'correct'),
               'points', coalesce((select sum(r.points) from public.rr_rounds r where r.team = t.id), 0))
             order by t.sort_order, t.id)
        from public.teams t where t.active), '[]'::jsonb),
    'words', jsonb_build_object(
      'easy_total', (select count(*) from public.rr_words w where w.difficulty = 'easy'),
      'easy_left', (select count(*) from public.rr_words w where w.difficulty = 'easy'
                     and not exists (select 1 from public.rr_rounds r where r.word_id = w.id and r.status <> 'cancelled')),
      'normal_total', (select count(*) from public.rr_words w where w.difficulty = 'normal'),
      'normal_left', (select count(*) from public.rr_words w where w.difficulty = 'normal'
                       and not exists (select 1 from public.rr_rounds r where r.word_id = w.id and r.status <> 'cancelled'))));
end $$;

create function public.host_rr_words()
returns table (id uuid, word text, difficulty text, used boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  return query
    select w.id, w.word, w.difficulty,
           exists (select 1 from public.rr_rounds r where r.word_id = w.id and r.status <> 'cancelled')
      from public.rr_words w order by w.difficulty, w.created_at, w.word;
end $$;

-- 여러 단어를 한 번에 등록한다. 이미 있는 단어는 건너뛰고, 새로 들어간 개수를 돌려준다.
create function public.host_rr_add_words(p_words text[], p_difficulty text)
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  v_count int;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_difficulty not in ('easy', 'normal') then raise exception 'INVALID_WORDS'; end if;
  if coalesce(array_length(p_words, 1), 0) not between 1 and 500 then raise exception 'INVALID_WORDS'; end if;
  with cleaned as (
    select distinct btrim(regexp_replace(w, '\s+', ' ', 'g')) as word from unnest(p_words) w
  ), ins as (
    insert into public.rr_words (word, difficulty)
    select c.word, p_difficulty from cleaned c where char_length(c.word) between 1 and 20
    on conflict (word) do nothing returning 1
  )
  select count(*) into v_count from ins;
  return v_count;
end $$;

create function public.host_rr_delete_word(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  -- 쓴 단어는 기록이 있어 지우지 않는다.
  delete from public.rr_words w where w.id = p_id
     and not exists (select 1 from public.rr_rounds r where r.word_id = w.id);
  if not found then raise exception 'WORD_IN_USE'; end if;
end $$;

create function public.host_rr_set_difficulty(p_id uuid, p_difficulty text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_difficulty not in ('easy', 'normal') then raise exception 'INVALID_WORDS'; end if;
  update public.rr_words w set difficulty = p_difficulty where w.id = p_id;
end $$;

create function public.host_rr_set_settings(
  p_draw int, p_answer int, p_rounds int, p_points int, p_difficulty text[])
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_draw not between 3 and 60 or p_answer not between 3 and 60 or p_rounds not between 1 and 10
     or p_points not between 0 and 1000
     or coalesce(array_length(p_difficulty, 1), 0) = 0
     or exists (select 1 from unnest(p_difficulty) d where d not in ('easy', 'normal')) then
    raise exception 'INVALID_SETTINGS';
  end if;
  update public.rr_settings
     set draw_seconds = p_draw, answer_seconds = p_answer, rounds_per_team = p_rounds,
         points = p_points, round_difficulty = p_difficulty;
end $$;

-- ── 참가자·대시보드 ───────────────────────────────────────

-- 현재 라운드. 제시어는 그리는 팀원에게만(진행 중), 판정 후에는 모두에게 보인다.
create function public.rr_state()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_round public.rr_rounds;
  v_role text;
  v_word text;
  v_hide boolean;
begin
  select r.* into v_round from public.rr_rounds r join public.event_state e on e.stage_id = r.stage_id
   where r.status <> 'cancelled' order by r.created_at desc limit 1;
  if not found then return null; end if;
  -- 룰렛 연출이 끝나기 전에는 정답자와 순서를 숨긴다. (호스트는 바로 본다. 대시보드는 연출이 끝나면 보여 준다.)
  v_hide := v_round.status = 'ready' and v_round.announce_at > clock_timestamp() and not public.is_admin();
  v_role := case
    when v_hide then 'other'
    when v_uid is not null and v_uid = v_round.guesser_id then 'guesser'
    when exists (select 1 from public.rr_turns t where t.round_id = v_round.id and t.user_id = v_uid) then 'drawer'
    else 'other' end;
  if v_round.status = 'done' or (v_role = 'drawer' and v_round.status = 'running') then
    select w.word into v_word from public.rr_words w where w.id = v_round.word_id;
  end if;
  return jsonb_build_object(
    'round_id', v_round.id, 'version', v_round.version, 'team', v_round.team, 'round_no', v_round.round_no,
    'rounds_per_team', (select s.rounds_per_team from public.rr_settings s),
    'status', v_round.status, 'role', v_role, 'word', v_word,
    'draw_s', v_round.draw_s, 'answer_s', v_round.answer_s,
    'starts_at', v_round.starts_at, 'answer_starts_at', v_round.answer_starts_at,
    'answer_ends_at', v_round.answer_ends_at, 'result', v_round.result, 'points', v_round.points,
    'announce_at', v_round.announce_at,
    -- 룰렛에 돌릴 참가자 이름. 누가 정답자인지는 알 수 없다.
    'candidates', coalesce((
      select jsonb_agg(p.display_name order by p.display_name) from public.profiles p
       where p.id = v_round.guesser_id or p.id in (select t.user_id from public.rr_turns t where t.round_id = v_round.id)),
      '[]'::jsonb),
    'guesser', case when v_hide then null else (select jsonb_build_object('id', p.id, 'name', p.display_name)
                  from public.profiles p where p.id = v_round.guesser_id) end,
    'turns', case when v_hide then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
               'seq', t.seq, 'user_id', t.user_id, 'name', p.display_name,
               'starts_at', t.starts_at, 'ends_at', t.ends_at, 'status', t.status) order by t.seq)
        from public.rr_turns t left join public.profiles p on p.id = t.user_id
       where t.round_id = v_round.id), '[]'::jsonb) end);
end $$;

-- 라운드의 그림(차례별 선 데이터). 그림에는 제시어가 없으므로 누구나 볼 수 있다.
create function public.rr_strokes(p_round_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('seq', t.seq, 'user_id', t.user_id, 'strokes', t.strokes)
                            order by t.seq), '[]'::jsonb)
    from public.rr_turns t join public.rr_rounds r on r.id = t.round_id
   where t.round_id = p_round_id and r.status <> 'cancelled';
$$;

-- 그리는 사람이 자기 차례의 선 전체를 저장한다. 진행 중에는 몇 초마다 스냅샷으로, 끝나면 마지막으로 한 번 더.
create function public.rr_save_strokes(p_round_id uuid, p_seq int, p_strokes jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_turn public.rr_turns;
  v_round public.rr_rounds;
  v_now timestamptz := clock_timestamp();
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if jsonb_typeof(p_strokes) is distinct from 'array' then raise exception 'INVALID_STROKES'; end if;
  if octet_length(p_strokes::text) > 400000 then raise exception 'TOO_LARGE'; end if;
  select * into v_round from public.rr_rounds r where r.id = p_round_id;
  select * into v_turn from public.rr_turns t where t.round_id = p_round_id and t.seq = p_seq;
  if v_round.id is null or v_turn.user_id is distinct from auth.uid() then raise exception 'NOT_YOUR_TURN'; end if;
  -- 내 차례 직전부터 끝난 뒤 3초까지만 받는다. (마지막 전송 여유)
  if v_round.status not in ('running', 'done') or v_turn.starts_at is null
     or v_now < v_turn.starts_at - interval '2 seconds' or v_now > v_turn.ends_at + interval '3 seconds' then
    raise exception 'NOT_YOUR_TURN';
  end if;
  update public.rr_turns t set strokes = p_strokes where t.round_id = p_round_id and t.seq = p_seq;
end $$;

-- 리더보드: 팀별 결과와 라운드 목록. 제시어는 판정이 끝난 라운드만 공개한다.
create function public.get_rr_summary()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'rounds_per_team', (select s.rounds_per_team from public.rr_settings s),
    'points', (select s.points from public.rr_settings s),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object(
               'team', t.id,
               'done', (select count(*) from public.rr_rounds r
                         where r.team = t.id and r.status = 'done' and r.result <> 'skipped'),
               'correct', (select count(*) from public.rr_rounds r where r.team = t.id and r.result = 'correct'),
               'points', coalesce((select sum(r.points) from public.rr_rounds r where r.team = t.id), 0))
             order by t.sort_order, t.id)
        from public.teams t where t.active), '[]'::jsonb),
    'rounds', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'team', r.team, 'round_no', r.round_no, 'result', r.result, 'points', r.points,
               'word', (select w.word from public.rr_words w where w.id = r.word_id),
               'guesser', (select p.display_name from public.profiles p where p.id = r.guesser_id),
               'drawers', coalesce((select jsonb_agg(p.display_name order by t.seq)
                                      from public.rr_turns t join public.profiles p on p.id = t.user_id
                                     where t.round_id = r.id), '[]'::jsonb))
             order by r.created_at)
        from public.rr_rounds r where r.status = 'done'), '[]'::jsonb));
$$;

-- ── 점수 · 초기화 · 종료 ───────────────────────────────────

-- 릴레이 그림 퀴즈는 라운드 정답 점수를 팀에 합산한다. 그 밖의 규칙은 0010과 같다.
create or replace function public.team_game_points()
returns table (game_id text, team text, points int)
language sql stable security definer set search_path = ''
as $$
  with cfg as (
    select e.tug_placement_points as tug_points, e.individual_top_points as top from public.event_settings e
  ),
  revealed as (
    select s.id as stage_id, s.game_id, g.mode, g.config
      from public.stage_runs r
      join public.stages s on s.id = r.stage_id
      join public.games g on g.id = s.game_id
     where r.revealed_at is not null
  ),
  headcount as (
    select count(*)::int as n from auth.users u where public.team_of(u.id) is not null
  ),
  ranked as (
    select v.game_id, sc.team,
           row_number() over (partition by sc.game_id order by sc.rank_value, sc.achieved_at, sc.user_id) as place
      from public.scores sc
      join revealed v on v.game_id = sc.game_id and v.mode = 'individual'
     where sc.team is not null
  ),
  earned as (
    select ranked.game_id, ranked.team,
           greatest(coalesce((select cfg.top from cfg), (select h.n from headcount h)) - ranked.place + 1, 0)::int as points
      from ranked
    union all
    select v.game_id, p.team, coalesce((select cfg.tug_points[p.place] from cfg), 0)
      from revealed v
      cross join lateral public.tug_placements() p
     where v.mode = 'team' and v.config ->> 'engine' = 'tug'
    union all
    select v.game_id, r.team, r.points
      from revealed v
      join public.rr_rounds r on r.stage_id = v.stage_id and r.status = 'done'
     where v.config ->> 'engine' = 'relay'
  )
  select earned.game_id, earned.team, sum(earned.points)::int
    from earned group by earned.game_id, earned.team;
$$;

create or replace function public.on_event_reset()
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.rr_rounds where true;
  delete from public.tug_rounds where true;
  delete from public.tug_matches where true;
  delete from public.team_bonus where true;
end $$;

-- 사회자가 종료하면 진행 중인 릴레이 라운드는 취소한다. (줄다리기 처리는 0004와 같다.)
create or replace function public.on_stage_end(p_stage_id text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_round public.tug_rounds;
begin
  update public.rr_rounds r set status = 'cancelled', version = r.version + 1
   where r.stage_id = p_stage_id and r.status in ('ready', 'running');

  select * into v_round from public.tug_rounds r
   where r.stage_id = p_stage_id and r.status = 'running';
  if not found then return; end if;
  if clock_timestamp() > v_round.ends_at + interval '3 seconds' then
    perform public.tug_decide(v_round.id);
  else
    update public.tug_rounds r set status = 'cancelled' where r.id = v_round.id;
  end if;
end $$;

-- host_action: 0003과 같고, 릴레이 그림 퀴즈의 공개 조건만 다르다.
create or replace function public.host_action(p_action text, p_version bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_state public.event_state;
  v_stage public.stages;
  v_target public.stages;
  v_mode text;
  v_run public.stage_runs;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  select * into v_state from public.event_state e for update;
  if v_state.version is distinct from p_version then raise exception 'STALE_STATE'; end if;
  select * into v_stage from public.stages s where s.id = v_state.stage_id;
  select g.mode into v_mode from public.games g where g.id = v_stage.game_id;

  if p_action in ('next', 'prev') then
    if v_state.phase = 'live' then raise exception 'STAGE_LIVE'; end if;
    if p_action = 'next' then
      select * into v_target from public.stages s
       where s.sort_order > v_stage.sort_order order by s.sort_order limit 1;
    else
      select * into v_target from public.stages s
       where s.sort_order < v_stage.sort_order order by s.sort_order desc limit 1;
    end if;
    if v_target.id is null then raise exception 'NO_STAGE'; end if;
    v_state.stage_id := v_target.id;
    v_state.phase := case
      when exists (select 1 from public.stage_runs r where r.stage_id = v_target.id) then 'ended'
      else 'ready' end;

  elsif p_action = 'start' then
    if v_stage.kind <> 'game' or v_state.phase = 'live' then raise exception 'INVALID_ACTION'; end if;
    delete from public.stage_runs r where r.stage_id = v_stage.id;  -- 다시 시작하면 공개 취소
    v_state.phase := 'live';
    perform public.on_stage_start(v_stage.id);

  elsif p_action = 'end' then
    if v_state.phase <> 'live' then raise exception 'INVALID_ACTION'; end if;
    insert into public.stage_runs (stage_id, ended_at) values (v_stage.id, clock_timestamp())
    on conflict (stage_id) do update set ended_at = excluded.ended_at;
    v_state.phase := 'ended';
    perform public.on_stage_end(v_stage.id);

  elsif p_action = 'reveal' then
    select * into v_run from public.stage_runs r where r.stage_id = v_stage.id;
    if v_state.phase <> 'ended' or v_run.stage_id is null or v_run.revealed_at is not null then
      raise exception 'INVALID_ACTION';
    end if;
    -- 릴레이 그림 퀴즈는 승자 대신 라운드 점수로 정하므로 승자 없이도 공개할 수 있다.
    if v_mode = 'team' and v_run.winner_team is null
       and not exists (select 1 from public.games g where g.id = v_stage.game_id and g.config ->> 'engine' = 'relay') then
      raise exception 'NO_WINNER';
    end if;
    -- 종료 직전에 시작한 도전의 제출을 기다린다.
    if v_mode = 'individual'
       and clock_timestamp() <= v_run.ended_at + interval '15 seconds'
       and exists (select 1 from public.attempts a
                    where a.game_id = v_stage.game_id and a.status = 'running'
                      and a.started_at <= v_run.ended_at
                      and a.started_at > v_run.ended_at - interval '60 seconds') then
      raise exception 'STILL_SUBMITTING';
    end if;
    update public.stage_runs r set revealed_at = clock_timestamp() where r.stage_id = v_stage.id;

  else
    raise exception 'INVALID_ACTION';
  end if;

  update public.event_state e
     set stage_id = v_state.stage_id, phase = v_state.phase,
         version = e.version + 1, updated_at = clock_timestamp()
   where e.id;
end $$;

-- ── 권한 ─────────────────────────────────────────────────

revoke execute on function
  public.rr_broadcast(uuid), public.rr_stage_id(), public.rr_pick_word(text, uuid[]),
  public.rr_assign(uuid, text, uuid[]), public.rr_can_draw(text),
  public.host_rr_prepare(text, uuid[]), public.host_rr_redraw(uuid, uuid[]), public.host_rr_other_word(uuid),
  public.host_rr_start(uuid), public.host_rr_skip_turn(uuid), public.host_rr_judge(uuid, text),
  public.host_rr_secret(), public.host_rr_overview(), public.host_rr_words(),
  public.host_rr_add_words(text[], text), public.host_rr_delete_word(uuid),
  public.host_rr_set_difficulty(uuid, text), public.host_rr_set_settings(int, int, int, int, text[]),
  public.rr_state(), public.rr_strokes(uuid), public.rr_save_strokes(uuid, int, jsonb), public.get_rr_summary(),
  public.team_game_points(), public.on_event_reset(), public.on_stage_end(text), public.host_action(text, bigint)
from public, anon, authenticated;

-- rr_can_draw는 Realtime 정책이 로그인한 사용자 권한으로 호출한다.
grant execute on function
  public.rr_can_draw(text),
  public.host_rr_prepare(text, uuid[]), public.host_rr_redraw(uuid, uuid[]), public.host_rr_other_word(uuid),
  public.host_rr_start(uuid), public.host_rr_skip_turn(uuid), public.host_rr_judge(uuid, text),
  public.host_rr_secret(), public.host_rr_overview(), public.host_rr_words(),
  public.host_rr_add_words(text[], text), public.host_rr_delete_word(uuid),
  public.host_rr_set_difficulty(uuid, text), public.host_rr_set_settings(int, int, int, int, text[]),
  public.rr_state(), public.rr_strokes(uuid), public.rr_save_strokes(uuid, int, jsonb), public.get_rr_summary(),
  public.host_action(text, bigint)
to authenticated;
