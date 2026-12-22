-- لعبة "برا السالفة". شغّله في Supabase → SQL Editor بعد migration.sql والملفات 002–005. آمن لإعادة التشغيل.
-- الكلمة السرية وهوية "اللي برا السالفة" والأصوات في جداول لا يملك العميل أي صلاحية عليها.

-- الحالة العامة فقط (لا أسرار): يقرؤها أعضاء الحفل وتصل عبر Realtime
create table if not exists public.salfa_games (
  wedding_id uuid primary key references public.weddings(id) on delete cascade,
  phase text not null default 'lobby' check (phase in ('lobby','play','vote','guess','result')),
  round int not null default 0,
  host uuid,
  turn uuid,
  target uuid,
  turn_no int not null default 0,
  category text,
  options text[],           -- خيارات التخمين، تُملأ في مرحلة guess فقط
  accused uuid,             -- يُملأ بعد كشف اللي برا السالفة
  result jsonb,             -- يُملأ في مرحلة result فقط
  version bigint not null default 1,
  phase_at timestamptz not null default now()
);
create table if not exists public.salfa_players (
  wedding_id uuid not null references public.salfa_games(wedding_id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  in_round boolean not null default false,
  targeted int not null default 0,
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (wedding_id, participant_id)
);
create table if not exists public.salfa_secrets (
  wedding_id uuid primary key references public.salfa_games(wedding_id) on delete cascade,
  word text,
  outsider uuid,
  recent text[] not null default '{}'
);
create table if not exists public.salfa_votes (
  wedding_id uuid not null references public.salfa_games(wedding_id) on delete cascade,
  voter uuid not null,
  suspect uuid not null check (suspect <> voter),
  primary key (wedding_id, voter)   -- صوت واحد لكل لاعب
);
create table if not exists public.salfa_words (
  word text primary key,
  category text not null
);

insert into public.salfa_words (category, word)
select c, unnest(string_to_array(w, '،')) from (values
  ('أكلات', 'كسكس،طاجين،بيتزا،شاورما،فلافل،سوشي،برغر،كبسة،حريرة،بسطيلة،معكرونة،منسف'),
  ('حيوانات', 'أسد،فيل،زرافة،جمل،بطريق،دلفين،تمساح،قنفذ،طاووس،كنغر،ثعلب،سلحفاة'),
  ('أماكن', 'مطار،مستشفى،مدرسة،شاطئ،مكتبة،ملعب،سوق،مطعم،متحف،حديقة،سينما،صالون الحلاقة'),
  ('مهن', 'طبيب،معلم،طيار،خباز،نجار،صياد،رسام،مهندس،ممرض،مصور،ميكانيكي،خياط'),
  ('أشياء في البيت', 'ثلاجة،غسالة،مرآة،وسادة،مكنسة،ملعقة،تلفاز،مفتاح،مظلة،سجادة،إبريق،مروحة'),
  ('الأعراس', 'خاتم،فستان الزفاف،كعكة العرس،باقة الورد،بطاقة الدعوة،المأذون،الحناء،الزغرودة،شهر العسل،العمارية،الهدية،قاعة الأفراح'),
  ('رياضات', 'كرة القدم،كرة السلة،السباحة،التنس،الملاكمة،ركوب الخيل،التزلج،الجودو،الجري،ركوب الدراجات،الكرة الطائرة،الشطرنج'),
  ('وسائل النقل', 'سيارة،قطار،طائرة،سفينة،دراجة،حافلة،مترو،منطاد،غواصة،سيارة الإسعاف،مروحية،عربة الخيل')
) as v(c, w)
on conflict do nothing;

alter table public.salfa_games enable row level security;
alter table public.salfa_players enable row level security;
alter table public.salfa_secrets enable row level security;
alter table public.salfa_votes enable row level security;
alter table public.salfa_words enable row level security;
revoke all on public.salfa_games, public.salfa_players, public.salfa_secrets, public.salfa_votes, public.salfa_words from public, anon, authenticated;
grant select on public.salfa_games to authenticated;
drop policy if exists salfa_games_select on public.salfa_games;
create policy salfa_games_select on public.salfa_games for select using (public.is_member(wedding_id));

-- ===== دوال داخلية (لا تُستدعى من العميل) =====
create or replace function public._salfa_finish(w uuid, p_winner text, p_reason text, p_guess text default null)
returns void language plpgsql security definer set search_path = public as $$
declare s salfa_secrets; t jsonb;
begin
  select * into s from salfa_secrets where wedding_id = w;
  select coalesce(jsonb_object_agg(suspect, n), '{}') into t
    from (select suspect, count(*) n from salfa_votes where wedding_id = w group by suspect) x;
  update salfa_games set phase = 'result', phase_at = now(), turn = null, target = null, options = null,
    accused = s.outsider,
    result = jsonb_build_object('winner', p_winner, 'reason', p_reason, 'outsider', s.outsider,
      'word', s.word, 'guess', p_guess, 'tally', t)
  where wedding_id = w;
end $$;

create or replace function public._salfa_next_turn(w uuid)
returns void language plpgsql security definer set search_path = public as $$
declare g salfa_games; a uuid; b uuid;
begin
  select * into g from salfa_games where wedding_id = w;
  select participant_id into a from salfa_players
    where wedding_id = w and in_round order by (participant_id is not distinct from g.target) desc, random() limit 1;
  select participant_id into b from salfa_players
    where wedding_id = w and in_round and participant_id <> a
    order by (participant_id is not distinct from g.turn), targeted, random() limit 1;
  update salfa_players set targeted = targeted + 1 where wedding_id = w and participant_id = b;
  update salfa_games set turn = a, target = b, turn_no = turn_no + 1 where wedding_id = w;
end $$;

create or replace function public._salfa_tally(w uuid)
returns void language plpgsql security definer set search_path = public as $$
declare s salfa_secrets; mine int; others int; cat text; opts text[];
begin
  select * into s from salfa_secrets where wedding_id = w;
  select count(*) into mine from salfa_votes where wedding_id = w and suspect = s.outsider;
  select coalesce(max(n), 0) into others from
    (select count(*) n from salfa_votes where wedding_id = w and suspect <> s.outsider group by suspect) x;
  if mine > others then  -- التعادل لصالح اللي برا السالفة
    select category into cat from salfa_games where wedding_id = w;
    select array_agg(word order by random()) into opts from (
      select s.word as word union all
      (select word from salfa_words where category = cat and word <> s.word order by random() limit 7)) o;
    update salfa_games set phase = 'guess', phase_at = now(), options = opts, accused = s.outsider where wedding_id = w;
  else
    perform _salfa_finish(w, 'outsider', 'escaped');
  end if;
end $$;

-- يزيل المنقطعين (أكثر من 60 ثانية) ويصلح الحالة. يجب استدعاؤها وصف اللعبة مقفول.
create or replace function public._salfa_reconcile(w uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare g salfa_games; s salfa_secrets; n int; changed boolean; h uuid;
begin
  delete from salfa_players where wedding_id = w and last_seen < now() - interval '60 seconds';
  changed := found;
  select * into g from salfa_games where wedding_id = w;
  if g.host is null or not exists (select 1 from salfa_players where wedding_id = w and participant_id = g.host) then
    select participant_id into h from salfa_players where wedding_id = w order by joined_at limit 1;
    if h is distinct from g.host then
      update salfa_games set host = h where wedding_id = w; changed := true;
    end if;
  end if;
  if g.phase not in ('play','vote','guess') then return changed; end if;

  select * into s from salfa_secrets where wedding_id = w;
  select count(*) into n from salfa_players where wedding_id = w and in_round;
  if not exists (select 1 from salfa_players where wedding_id = w and participant_id = s.outsider and in_round) then
    if g.phase = 'guess' then perform _salfa_finish(w, 'group', 'forfeit');
    else perform _salfa_finish(w, 'none', 'outsider_left'); end if;
    return true;
  end if;
  if g.phase = 'guess' then return changed; end if;
  if n < 3 then perform _salfa_finish(w, 'none', 'not_enough'); return true; end if;
  if g.phase = 'play' then
    if (select count(*) from salfa_players where wedding_id = w and in_round and participant_id in (g.turn, g.target)) < 2 then
      perform _salfa_next_turn(w); changed := true;
    end if;
  else
    delete from salfa_votes v where v.wedding_id = w and (
      not exists (select 1 from salfa_players p where p.wedding_id = w and p.in_round and p.participant_id = v.voter) or
      not exists (select 1 from salfa_players p where p.wedding_id = w and p.in_round and p.participant_id = v.suspect));
    if (select count(*) from salfa_votes where wedding_id = w) >= n then
      perform _salfa_tally(w); changed := true;
    end if;
  end if;
  return changed;
end $$;

-- ===== واجهة العميل =====
-- حالة مخصّصة للمستدعي: الكلمة تُرسل فقط للاعب في الجولة وليس برا السالفة.
create or replace function public.salfa_state(p_wedding uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid; g salfa_games; s salfa_secrets; inr boolean; out_me boolean; pl jsonb;
begin
  select id into me from participants where wedding_id = p_wedding and user_id = auth.uid();
  if me is null then raise exception 'not a participant'; end if;
  select * into g from salfa_games where wedding_id = p_wedding;
  select * into s from salfa_secrets where wedding_id = p_wedding;
  select coalesce(jsonb_agg(jsonb_build_object('pid', p.participant_id, 'name', pa.display_name, 'inRound', p.in_round,
      'voted', exists (select 1 from salfa_votes v where v.wedding_id = p_wedding and v.voter = p.participant_id))
      order by p.joined_at), '[]') into pl
    from salfa_players p join participants pa on pa.id = p.participant_id where p.wedding_id = p_wedding;
  select coalesce(in_round, false) into inr from salfa_players where wedding_id = p_wedding and participant_id = me;
  inr := coalesce(inr, false) and coalesce(g.phase in ('play','vote','guess'), false);
  out_me := inr and s.outsider is not distinct from me;
  return jsonb_build_object(
    'phase', coalesce(g.phase, 'lobby'), 'round', coalesce(g.round, 0), 'version', coalesce(g.version, 0),
    'host', g.host, 'turn', g.turn, 'target', g.target, 'turnNo', coalesce(g.turn_no, 0),
    'category', g.category, 'options', to_jsonb(g.options), 'accused', g.accused, 'result', g.result,
    'age', coalesce(extract(epoch from now() - g.phase_at)::int, 0), 'players', pl,
    'joined', exists (select 1 from salfa_players where wedding_id = p_wedding and participant_id = me),
    'inRound', inr, 'outsider', out_me,
    'word', case when inr and not out_me then s.word end,
    'myVote', (select suspect from salfa_votes where wedding_id = p_wedding and voter = me));
end $$;

create or replace function public.salfa_act(p_wedding uuid, p_action text, p_round int default null, p_arg text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid; g salfa_games; changed boolean := false; wd text; cat text; rec text[]; out_id uuid;
begin
  select id into me from participants where wedding_id = p_wedding and user_id = auth.uid();
  if me is null then raise exception 'not a participant'; end if;
  if exists (select 1 from weddings where id = p_wedding and status = 'ended') then raise exception 'wedding ended'; end if;
  if p_action = 'join' then
    insert into salfa_games (wedding_id, host) values (p_wedding, me) on conflict do nothing;
  end if;
  select * into g from salfa_games where wedding_id = p_wedding for update;  -- كل التغييرات متسلسلة
  if not found then return salfa_state(p_wedding); end if;

  if p_action = 'join' then
    insert into salfa_players (wedding_id, participant_id) values (p_wedding, me)
      on conflict (wedding_id, participant_id) do update set last_seen = now();
    changed := true;
  else
    update salfa_players set last_seen = now() where wedding_id = p_wedding and participant_id = me;
  end if;
  if p_action = 'leave' then
    delete from salfa_players where wedding_id = p_wedding and participant_id = me;
    changed := true;
  end if;
  changed := _salfa_reconcile(p_wedding) or changed;
  select * into g from salfa_games where wedding_id = p_wedding;

  if p_action not in ('join','leave','beat') then
    if not exists (select 1 from salfa_players where wedding_id = p_wedding and participant_id = me) then
      raise exception 'not joined';
    end if;
    if p_round is distinct from g.round then raise exception 'stale round'; end if;

    if p_action = 'start' then
      if g.host is distinct from me then raise exception 'host only'; end if;
      if g.phase not in ('lobby','result') then raise exception 'wrong phase'; end if;
      if (select count(*) from salfa_players where wedding_id = p_wedding) < 3 then raise exception 'need three players'; end if;
      insert into salfa_secrets (wedding_id) values (p_wedding) on conflict do nothing;
      select recent into rec from salfa_secrets where wedding_id = p_wedding;
      select word, category into wd, cat from salfa_words order by (word = any(rec)), random() limit 1;
      select participant_id into out_id from salfa_players where wedding_id = p_wedding order by random() limit 1;
      update salfa_secrets set word = wd, outsider = out_id, recent = (array_prepend(wd, rec))[1:40] where wedding_id = p_wedding;
      delete from salfa_votes where wedding_id = p_wedding;
      update salfa_players set in_round = true, targeted = 0 where wedding_id = p_wedding;
      update salfa_games set phase = 'play', phase_at = now(), round = round + 1, category = cat, turn = null, target = null,
        turn_no = 0, options = null, accused = null, result = null where wedding_id = p_wedding;
      perform _salfa_next_turn(p_wedding);
    elsif p_action = 'next' then
      if g.phase <> 'play' then raise exception 'wrong phase'; end if;
      if p_arg is distinct from g.turn_no::text then raise exception 'stale turn'; end if;
      if me not in (g.turn, g.target) and me is distinct from g.host then raise exception 'not your turn'; end if;
      perform _salfa_next_turn(p_wedding);
    elsif p_action = 'open_vote' then
      if g.host is distinct from me then raise exception 'host only'; end if;
      if g.phase <> 'play' then raise exception 'wrong phase'; end if;
      if g.turn_no < (select count(*) from salfa_players where wedding_id = p_wedding and in_round) then
        raise exception 'too early'; end if;
      update salfa_games set phase = 'vote', phase_at = now(), turn = null, target = null where wedding_id = p_wedding;
    elsif p_action = 'vote' then
      if g.phase <> 'vote' then raise exception 'wrong phase'; end if;
      if not exists (select 1 from salfa_players where wedding_id = p_wedding and participant_id = me and in_round)
        then raise exception 'spectator'; end if;
      if p_arg = me::text or not exists (select 1 from salfa_players where wedding_id = p_wedding and in_round and participant_id::text = p_arg)
        then raise exception 'invalid vote'; end if;
      insert into salfa_votes values (p_wedding, me, p_arg::uuid) on conflict do nothing;
      if not found then raise exception 'already voted'; end if;
      if (select count(*) from salfa_votes where wedding_id = p_wedding)
         >= (select count(*) from salfa_players where wedding_id = p_wedding and in_round) then
        perform _salfa_tally(p_wedding);
      end if;
    elsif p_action = 'close_vote' then
      if g.host is distinct from me then raise exception 'host only'; end if;
      if g.phase <> 'vote' then raise exception 'wrong phase'; end if;
      if g.phase_at > now() - interval '60 seconds' then raise exception 'too early'; end if;
      perform _salfa_tally(p_wedding);
    elsif p_action = 'guess' then
      if g.phase <> 'guess' then raise exception 'wrong phase'; end if;
      select outsider, word into out_id, wd from salfa_secrets where wedding_id = p_wedding;
      if me is distinct from out_id then raise exception 'outsider only'; end if;
      if p_arg is null or not (p_arg = any(g.options)) then raise exception 'invalid guess'; end if;
      perform _salfa_finish(p_wedding, case when p_arg = wd then 'outsider' else 'group' end,
        case when p_arg = wd then 'guessed' else 'missed' end, p_arg);
    elsif p_action = 'skip_guess' then
      if g.host is distinct from me then raise exception 'host only'; end if;
      if g.phase <> 'guess' then raise exception 'wrong phase'; end if;
      if g.phase_at > now() - interval '60 seconds' then raise exception 'too early'; end if;
      perform _salfa_finish(p_wedding, 'group', 'forfeit');
    else
      raise exception 'bad action';
    end if;
    changed := true;
  end if;

  if changed then update salfa_games set version = version + 1 where wedding_id = p_wedding; end if;
  return salfa_state(p_wedding);
end $$;

revoke execute on function public._salfa_finish(uuid, text, text, text), public._salfa_next_turn(uuid),
  public._salfa_tally(uuid), public._salfa_reconcile(uuid), public.salfa_state(uuid),
  public.salfa_act(uuid, text, int, text) from public, anon, authenticated;
grant execute on function public.salfa_state(uuid), public.salfa_act(uuid, text, int, text) to authenticated;

do $$ begin
  alter publication supabase_realtime add table public.salfa_games;
exception when duplicate_object then null;
end $$;
