-- SBL 친구 기능용 테이블과 규칙.
-- Supabase 대시보드 → SQL Editor 에 통째로 붙여 넣고 한 번 실행한다.
-- 그리고 Authentication → Sign In / Providers 에서 "Allow anonymous sign-ins" 를 켠다.

-- 친구 코드: 헷갈리는 글자(0 O 1 I)를 뺀 6자
create or replace function public.gen_code() returns text
language sql volatile set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
  from generate_series(1, 6)
$$;

create table public.profiles (
  id uuid primary key default auth.uid() references auth.users on delete cascade,
  nickname text not null check (char_length(btrim(nickname)) between 1 and 20),
  code text not null unique default public.gen_code(),
  created_at timestamptz not null default now()
);

-- 한 사람의 기록 전체를 한 줄에 둔다 (앱이 기기에 저장하는 모양 그대로)
create table public.logs (
  user_id uuid primary key default auth.uid() references public.profiles on delete cascade,
  data jsonb not null check (pg_column_size(data) < 5000000),
  last_date text,
  updated_at timestamptz not null default now()
);

create table public.friendships (
  requester uuid not null references public.profiles on delete cascade,
  addressee uuid not null references public.profiles on delete cascade,
  accepted boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (requester, addressee),
  check (requester <> addressee)
);
create index on public.friendships (addressee);

-- 나와 요청이든 친구든 이어진 사람인가 (닉네임을 보여 줄 범위)
create or replace function public.is_linked(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.friendships f
    where (f.requester = auth.uid() and f.addressee = other)
       or (f.addressee = auth.uid() and f.requester = other))
$$;

-- 서로 수락한 친구인가 (기록을 보여 줄 범위)
create or replace function public.is_friend(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.friendships f
    where f.accepted
      and ((f.requester = auth.uid() and f.addressee = other)
        or (f.addressee = auth.uid() and f.requester = other)))
$$;

-- 코드로 친구 요청. 상대가 먼저 요청해 둔 상태면 바로 친구가 된다
create or replace function public.request_friend(friend_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  target uuid;
begin
  if me is null or not exists (select 1 from public.profiles where id = me) then
    raise exception 'not joined';
  end if;
  select id into target from public.profiles where code = upper(btrim(friend_code));
  if target is null then return 'not_found'; end if;
  if target = me then return 'self'; end if;
  if exists (select 1 from public.friendships where requester = target and addressee = me) then
    update public.friendships set accepted = true where requester = target and addressee = me;
    return 'accepted';
  end if;
  insert into public.friendships (requester, addressee) values (me, target) on conflict do nothing;
  return 'requested';
end
$$;

alter table public.profiles enable row level security;
alter table public.logs enable row level security;
alter table public.friendships enable row level security;

-- 기본 권한을 걷어 내고 필요한 것만 준다. 로그인하지 않은 요청(anon)은 아무것도 못 한다
revoke all on public.profiles, public.logs, public.friendships from anon, authenticated;
grant select, insert, delete on public.profiles to authenticated;
grant update (nickname) on public.profiles to authenticated;
grant select, insert, update on public.logs to authenticated;
grant select, delete on public.friendships to authenticated;
grant update (accepted) on public.friendships to authenticated;

revoke execute on function public.gen_code(), public.is_linked(uuid), public.is_friend(uuid), public.request_friend(text) from public, anon;
grant execute on function public.gen_code(), public.is_linked(uuid), public.is_friend(uuid), public.request_friend(text) to authenticated;

create policy "내 프로필과 이어진 사람의 프로필을 본다" on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_linked(id));
create policy "내 프로필만 만든다" on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy "내 프로필만 고친다" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "내 프로필만 지운다" on public.profiles
  for delete to authenticated using (id = auth.uid());

create policy "내 기록과 친구의 기록을 본다" on public.logs
  for select to authenticated using (user_id = auth.uid() or public.is_friend(user_id));
create policy "내 기록만 올린다" on public.logs
  for insert to authenticated with check (user_id = auth.uid());
create policy "내 기록만 고친다" on public.logs
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "내가 낀 관계만 본다" on public.friendships
  for select to authenticated using (requester = auth.uid() or addressee = auth.uid());
create policy "받은 요청만 수락한다" on public.friendships
  for update to authenticated using (addressee = auth.uid()) with check (addressee = auth.uid());
create policy "내가 낀 관계만 끊는다" on public.friendships
  for delete to authenticated using (requester = auth.uid() or addressee = auth.uid());
