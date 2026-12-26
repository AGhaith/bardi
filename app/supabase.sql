-- Run once in the Supabase SQL editor. One row per deck file; every account sees only its own rows.
create table public.files (
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  path text not null check (length(path) < 300),
  body text not null check (length(body) < 28000000), -- base64, about 20 MB
  rev bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key (owner, path)
);

alter table public.files enable row level security;
revoke all on public.files from anon;
grant select, insert, update, delete on public.files to authenticated;

create policy "own files" on public.files for all to authenticated
  using ((select auth.uid()) = owner)
  with check ((select auth.uid()) = owner);
