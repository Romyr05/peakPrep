-- PeakPrep cloud sync schema for Supabase (free Postgres tier).
-- Run this once in Supabase Dashboard -> SQL Editor.

create table if not exists public.peakprep_saves (
  user_id uuid primary key references auth.users (id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.peakprep_saves enable row level security;

drop policy if exists "Users can read own save" on public.peakprep_saves;
create policy "Users can read own save"
  on public.peakprep_saves for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own save" on public.peakprep_saves;
create policy "Users can insert own save"
  on public.peakprep_saves for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own save" on public.peakprep_saves;
create policy "Users can update own save"
  on public.peakprep_saves for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own save" on public.peakprep_saves;
create policy "Users can delete own save"
  on public.peakprep_saves for delete
  using (auth.uid() = user_id);
