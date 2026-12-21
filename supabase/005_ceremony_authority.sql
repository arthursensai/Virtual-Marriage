-- شغّله يدويًا في Supabase SQL Editor بعد الملفات السابقة.
create table if not exists public.ceremonies (
  wedding_id uuid primary key references public.weddings(id) on delete cascade,
  round int not null default 1,
  groom_accepted_at timestamptz,
  bride_accepted_at timestamptz,
  groom_signature text,
  bride_signature text,
  completed_at timestamptz
);
alter table public.ceremonies enable row level security;
revoke all on public.ceremonies from anon, authenticated;
grant select on public.ceremonies to authenticated;
drop policy if exists ceremonies_select on public.ceremonies;
create policy ceremonies_select on public.ceremonies for select using (public.is_member(wedding_id));

-- العريس فقط: يبدأ جولة جديدة (يلغي موافقات وتوقيعات السابقة)
create or replace function public.ceremony_start(p_wedding uuid)
returns public.ceremonies language plpgsql security definer set search_path = public as $$
declare c public.ceremonies;
begin
  if not exists (select 1 from weddings where id = p_wedding and husband_id = auth.uid() and status <> 'ended')
    then raise exception 'forbidden'; end if;
  insert into ceremonies (wedding_id) values (p_wedding)
  on conflict (wedding_id) do update set round = ceremonies.round + 1,
    groom_accepted_at = null, bride_accepted_at = null,
    groom_signature = null, bride_signature = null, completed_at = null
  returning * into c;
  return c;
end $$;

-- p_signature = null تعني "قبول"، وإلا "توقيع". الدور يُشتق من auth.uid() فقط.
create or replace function public.ceremony_act(p_wedding uuid, p_round int, p_signature text default null)
returns public.ceremonies language plpgsql security definer set search_path = public as $$
declare w weddings; c ceremonies; g boolean; s text := nullif(trim(p_signature), '');
begin
  select * into w from weddings where id = p_wedding;
  if auth.uid() is null or (auth.uid() is distinct from w.husband_id and auth.uid() is distinct from w.wife_id)
    then raise exception 'forbidden'; end if;
  g := auth.uid() = w.husband_id;
  select * into c from ceremonies where wedding_id = p_wedding for update; -- يمنع السباق
  if not found or c.round is distinct from p_round then raise exception 'stale round'; end if;

  if p_signature is null then
    update ceremonies set
      groom_accepted_at = case when g then coalesce(groom_accepted_at, now()) else groom_accepted_at end,
      bride_accepted_at = case when not g then coalesce(bride_accepted_at, now()) else bride_accepted_at end
    where wedding_id = p_wedding returning * into c;
  else
    if c.groom_accepted_at is null or c.bride_accepted_at is null then raise exception 'not accepted yet'; end if;
    if s is null or char_length(s) > 40 then raise exception 'bad signature'; end if;
    update ceremonies set
      groom_signature = case when g then coalesce(groom_signature, s) else groom_signature end,
      bride_signature = case when not g then coalesce(bride_signature, s) else bride_signature end
    where wedding_id = p_wedding returning * into c;
    update ceremonies set completed_at = coalesce(completed_at, now())
    where wedding_id = p_wedding and groom_signature is not null and bride_signature is not null;
    select * into c from ceremonies where wedding_id = p_wedding;
  end if;
  return c;
end $$;

revoke execute on function public.ceremony_start(uuid), public.ceremony_act(uuid, int, text) from public, anon;
grant execute on function public.ceremony_start(uuid), public.ceremony_act(uuid, int, text) to authenticated;
alter publication supabase_realtime add table public.ceremonies;
