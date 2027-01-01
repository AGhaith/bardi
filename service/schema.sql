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

-- What people tell us about themselves after their first sign-in. Usernames are kept in small letters, so Ann and ann are the same one.
create table public.people (
  owner uuid primary key,
  name text not null check (length(name) between 1 and 80),
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  born date not null,
  renamed_at timestamptz, -- the last change of username; the first one can be made at any time
  picture text check (length(picture) <= 100000), -- a small square JPEG as a data: address, made by the app
  created_at timestamptz not null default now()
);
alter table public.people enable row level security;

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

-- One row per deck in the store. `live` is what everybody sees, `waiting` what the keeper still has to approve:
-- {object, title, about, author, slides, dune}, where `object` names its two files in the bardi-shared bucket. `dune` is there
-- for a deck that belongs with others: {id, name, about, at}, the same id for all of them. A look is in here too: its path is
-- looks/<id>, it has {object, title, about, look}, and no files.
create table public.store (
  id text primary key,
  owner uuid not null,
  path text not null check (length(path) < 300),
  live jsonb,
  waiting jsonb,
  declined text,
  downloads integer not null default 0,
  live_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (owner, path)
);
alter table public.store enable row level security;

-- What is wrong with a mirage in the store or behind a link, for the store's keeper. `subject` is the id in public.store or
-- public.shares, which stays when the mirage is updated. Nobody has to sign in to report, and no trace of them is kept.
create table public.reports (
  id bigint generated always as identity primary key,
  subject text not null,
  why text not null check (length(why) between 1 and 1000),
  marks jsonb not null default '[]', -- places on its slides: { slide, x, y, w, h }, the last four as parts of the slide
  at timestamptz not null default now()
);
create index on public.reports (subject);
alter table public.reports enable row level security;

-- One row per chat of someone who turned chat sync on: the messages as JSON, without attached files. A deleted chat keeps
-- an empty row, so the person's other computers delete it too.
create table public.chats (
  owner uuid not null,
  id text not null check (id ~ '^[A-Za-z0-9-]{1,64}$'),
  body text not null check (length(body) <= 1000000),
  rev bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key (owner, id)
);
alter table public.chats enable row level security;
