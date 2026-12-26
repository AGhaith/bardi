-- Run once in the Neon SQL editor. One row per backed up file; the content is in R2 under `object`.
create table public.files (
  owner uuid not null, -- neon_auth user id
  path text not null check (length(path) < 300),
  object text not null,
  size integer not null check (size >= 0),
  mark text, -- fingerprint of the file before the app compressed it
  rev bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key (owner, path)
);
-- Only the Worker reads this table. With no policies, every other role sees nothing, even if the Data API is turned on.
alter table public.files enable row level security;

-- One row per shared deck. The page itself is in the bardi-shared bucket under `id`, which is also its address.
create table public.shares (
  owner uuid not null,
  path text not null check (length(path) < 300),
  id text not null unique,
  size integer not null check (size >= 0),
  updated_at timestamptz not null default now(),
  primary key (owner, path)
);
alter table public.shares enable row level security;
