-- 릴레이 그림 퀴즈: 속담 제시어와 단계별 힌트. SQL Editor에서 한 번 실행합니다. (0014 다음)
-- 1) 제시어 길이 제한을 20자 → 40자로 늘린다. (속담은 20자를 넘는 것이 있다.)
-- 2) 라운드에 힌트 단계를 둔다. 0=없음, 1=띄어쓰기 기준 글자 수, 2=각 덩어리의 첫 글자.
--    2단계 힌트를 쓰고 맞히면 정답 점수는 절반(내림)이다.
-- 3) 일괄 등록은 띄어쓰기를 그대로 저장한다. (연속 공백만 하나로 줄인다.)

alter table public.rr_words drop constraint if exists rr_words_word_check;
alter table public.rr_words add constraint rr_words_word_check check (char_length(word) between 1 and 40);

alter table public.rr_rounds add column hint_level int not null default 0 check (hint_level between 0 and 2);

-- 호스트: 힌트를 한 단계 공개한다. 진행 중인 라운드에서만, 한 번에 한 단계씩만 올릴 수 있다.
-- 이미 그 단계 이상이면 아무것도 하지 않는다. (더블 클릭·다른 호스트 화면과 겹쳐도 안전)
create function public.host_rr_hint(p_round_id uuid, p_level int)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_round public.rr_rounds;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_level is null or p_level not in (1, 2) then raise exception 'INVALID_ACTION'; end if;
  perform pg_advisory_xact_lock(hashtextextended('relay', 0));
  select * into v_round from public.rr_rounds r where r.id = p_round_id for update;
  if not found or v_round.status <> 'running' then raise exception 'INVALID_ACTION'; end if;
  if v_round.hint_level >= p_level then return; end if;
  if p_level <> v_round.hint_level + 1 then raise exception 'INVALID_ACTION'; end if;
  update public.rr_rounds r set hint_level = p_level, version = r.version + 1 where r.id = p_round_id;
  perform public.rr_broadcast(p_round_id);
end $$;

revoke execute on function public.host_rr_hint(uuid, int) from public, anon, authenticated;
grant execute on function public.host_rr_hint(uuid, int) to authenticated;

create or replace function public.rr_state()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_round public.rr_rounds;
  v_role text;
  v_word text;
  v_hint jsonb;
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
  -- 힌트: 호스트가 단계별로 공개한다. 1단계는 띄어쓰기 기준 글자 수, 2단계는 각 덩어리의 첫 글자. 제시어 자체는 나가지 않는다.
  if v_round.status = 'running' and v_round.hint_level > 0 then
    select jsonb_build_object('level', v_round.hint_level, 'words', jsonb_agg(
             jsonb_build_object('len', char_length(t.tok),
                                'first', case when v_round.hint_level >= 2 then left(t.tok, 1) end) order by t.ord))
      into v_hint
      from public.rr_words w,
           regexp_split_to_table(btrim(w.word), '\s+') with ordinality as t (tok, ord)
     where w.id = v_round.word_id;
  end if;
  return jsonb_build_object(
    'hint', v_hint, 'hint_level', v_round.hint_level,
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

create or replace function public.host_rr_judge(p_round_id uuid, p_result text)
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
           -- 2단계 힌트(첫 글자 공개)를 썼으면 정답 점수는 절반(내림)이다.
           points = case when p_result <> 'correct' then 0
                         when v_round.hint_level >= 2 then v_points / 2
                         else v_points end
     where r.id = p_round_id;
  end if;
  perform public.rr_broadcast(p_round_id);
end $$;

create or replace function public.host_rr_add_words(p_words text[], p_difficulty text)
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
    select c.word, p_difficulty from cleaned c where char_length(c.word) between 1 and 40
    on conflict (word) do nothing returning 1
  )
  select count(*) into v_count from ins;
  return v_count;
end $$;
