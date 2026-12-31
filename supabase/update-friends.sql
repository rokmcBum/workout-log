-- 친구 탭 업데이트: 프로필 사진, 메시지, 푸시 알림.
-- schema.sql 을 이미 실행한 프로젝트에서, Supabase 대시보드 → SQL Editor 에 통째로 붙여 넣고 실행한다.
-- 여러 번 실행해도 된다.

alter table public.profiles add column if not exists avatar text;
alter table public.profiles drop constraint if exists profiles_avatar_size;
alter table public.profiles add constraint profiles_avatar_size check (char_length(avatar) < 100000);
grant update (avatar) on public.profiles to authenticated;

create table if not exists public.messages (
  id bigint generated always as identity primary key,
  sender uuid not null default auth.uid() references public.profiles on delete cascade,
  recipient uuid not null references public.profiles on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 200),
  read boolean not null default false,
  pushed boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists messages_recipient on public.messages (recipient, read);

-- 알림을 받을 기기
create table if not exists public.push_subs (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  sub jsonb not null check (pg_column_size(sub) < 4000)
);

-- 알림 발송용 열쇠. 서버 함수만 읽을 수 있다
create table if not exists public.app_keys (
  id int primary key check (id = 1),
  public_key text not null,
  private_key text not null
);

alter table public.messages enable row level security;
alter table public.push_subs enable row level security;
alter table public.app_keys enable row level security;

revoke all on public.messages, public.push_subs, public.app_keys from anon, authenticated;
grant select on public.messages to authenticated;
grant insert (recipient, body) on public.messages to authenticated;
grant update (read) on public.messages to authenticated;
grant select, insert, update, delete on public.push_subs to authenticated;
grant select, insert, update, delete on public.messages, public.push_subs, public.app_keys to service_role;
grant select on public.profiles to service_role;

drop policy if exists "내가 주고받은 메시지만 본다" on public.messages;
create policy "내가 주고받은 메시지만 본다" on public.messages
  for select to authenticated using (sender = auth.uid() or recipient = auth.uid());
drop policy if exists "친구에게만 보낸다" on public.messages;
create policy "친구에게만 보낸다" on public.messages
  for insert to authenticated with check (sender = auth.uid() and public.is_friend(recipient));
drop policy if exists "받은 메시지만 읽음 처리한다" on public.messages;
create policy "받은 메시지만 읽음 처리한다" on public.messages
  for update to authenticated using (recipient = auth.uid()) with check (recipient = auth.uid());

drop policy if exists "내 기기만 다룬다" on public.push_subs;
create policy "내 기기만 다룬다" on public.push_subs
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 읽은 시각. 읽음으로 바뀔 때 서버 시각을 적는다
alter table public.messages add column if not exists read_at timestamptz;
create or replace function public.set_read_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.read and not old.read then new.read_at := now(); end if;
  return new;
end $$;
drop trigger if exists messages_read_at on public.messages;
create trigger messages_read_at before update on public.messages
  for each row execute function public.set_read_at();

notify pgrst, 'reload schema';
