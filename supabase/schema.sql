-- ClassTime — Supabase Schema & Row Level Security (RLS)
-- Run this script once in your Supabase project's SQL Editor.

create extension if not exists pgcrypto;

-- 1. Students roster
create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0 and char_length(name) <= 100),
  level text not null default '' check (char_length(level) <= 100),
  created_at timestamptz not null default now()
);

create unique index if not exists students_user_lower_name_idx
  on public.students (user_id, lower(trim(name)));

create index if not exists students_user_id_idx
  on public.students (user_id);

-- 2. Teaching sessions
create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  student_id uuid references public.students(id) on delete set null,
  date date not null,
  student_name text not null check (char_length(trim(student_name)) > 0 and char_length(student_name) <= 100),
  level text not null default '' check (char_length(level) <= 100),
  hours numeric(6, 2) not null check (hours > 0 and hours <= 500),
  status text not null default 'completed' check (status in ('completed', 'absent', 'cancelled')),
  created_at timestamptz not null default now()
);

create index if not exists sessions_user_date_idx
  on public.sessions (user_id, date desc, created_at desc);

create index if not exists sessions_user_student_idx
  on public.sessions (user_id, student_id);

-- 3. Row Level Security (RLS) — each authenticated user only sees & edits their own rows
alter table public.students enable row level security;
alter table public.sessions enable row level security;

drop policy if exists "Users can view own students" on public.students;
create policy "Users can view own students"
  on public.students for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own students" on public.students;
create policy "Users can insert own students"
  on public.students for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own students" on public.students;
create policy "Users can update own students"
  on public.students for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own students" on public.students;
create policy "Users can delete own students"
  on public.students for delete
  using (auth.uid() = user_id);

drop policy if exists "Users can view own sessions" on public.sessions;
create policy "Users can view own sessions"
  on public.sessions for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own sessions" on public.sessions;
create policy "Users can insert own sessions"
  on public.sessions for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own sessions" on public.sessions;
create policy "Users can update own sessions"
  on public.sessions for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own sessions" on public.sessions;
create policy "Users can delete own sessions"
  on public.sessions for delete
  using (auth.uid() = user_id);

-- 4. Table privileges for authenticated users and service_role
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on table public.students, public.sessions to authenticated, service_role;
