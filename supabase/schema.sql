-- ============================================================
-- KrishiHat V3 - Supabase (PostgreSQL) schema
-- Run this once in: Supabase dashboard > SQL Editor > New query
-- Safe to re-run: every statement uses IF NOT EXISTS.
-- ============================================================

-- Users (Farmer, Agricultural Officer, Administrator)
create table if not exists public.users (
  id            bigint generated always as identity primary key,
  name          text        not null,
  role          text        not null check (role in ('farmer','officer','admin')),
  active        boolean     not null default true,      -- Admin can deactivate
  district      text        not null,
  phone         text        not null unique,            -- normalised, e.g. 01712345678
  email         text        not null unique,            -- stored lower-case
  password_hash text        not null,                   -- bcrypt hash, never plain text
  bookmarks     bigint[]    not null default '{}',      -- saved guide ids (farmers)
  created_at    timestamptz not null default now()
);

-- Market prices. history keeps the last 7 prices, newest last (drives trend, sparkline, chart)
create table if not exists public.prices (
  id          bigint generated always as identity primary key,
  crop        text        not null,
  market      text        not null,
  district    text        not null,
  history     numeric[]   not null,
  updated_at  timestamptz not null default now(),
  unique (crop, market, district)
);

-- Price alerts (Farmer): notify when a price goes above / falls below a value
create table if not exists public.price_alerts (
  id          bigint generated always as identity primary key,
  user_id     bigint      not null references public.users(id) on delete cascade,
  crop        text        not null,
  direction   text        not null check (direction in ('above','below')),
  value       numeric     not null check (value > 0),
  district    text        not null default '',          -- '' = any district
  created_at  timestamptz not null default now()
);

-- Advisory library (guides written by officers)
create table if not exists public.articles (
  id          bigint generated always as identity primary key,
  title       text        not null,
  crop        text        not null,
  season      text        not null default 'All year',
  body        text        not null,
  author_id   bigint      not null references public.users(id) on delete cascade,
  created_at  timestamptz not null default now()
);

-- Ask an Expert: questions from farmers
create table if not exists public.questions (
  id          bigint generated always as identity primary key,
  user_id     bigint      not null references public.users(id) on delete cascade,
  crop        text        not null,
  title       text        not null,
  body        text        not null,
  image       text        not null default '',          -- small JPEG data URL (max ~150 KB), optional
  status      text        not null default 'open' check (status in ('open','answered','closed')),
  created_at  timestamptz not null default now()
);

-- Answers from officers. helpful_by lists the farmer ids who marked it helpful
create table if not exists public.answers (
  id           bigint generated always as identity primary key,
  question_id  bigint      not null references public.questions(id) on delete cascade,
  officer_id   bigint      not null references public.users(id) on delete cascade,
  body         text        not null,
  helpful_by   bigint[]    not null default '{}',
  created_at   timestamptz not null default now()
);

-- My Crops diary (Farmer)
create table if not exists public.crops (
  id            bigint generated always as identity primary key,
  user_id       bigint      not null references public.users(id) on delete cascade,
  crop          text        not null,
  area          numeric     not null check (area > 0),   -- decimal
  sow_date      date        not null,
  harvest_date  date        not null,
  note          text        not null default '',
  warned        boolean     not null default false,      -- 7-day harvest reminder already sent
  created_at    timestamptz not null default now()
);

-- In-app notifications (the bell)
create table if not exists public.notifications (
  id          bigint generated always as identity primary key,
  user_id     bigint      not null references public.users(id) on delete cascade,
  text        text        not null,
  read        boolean     not null default false,
  created_at  timestamptz not null default now()
);

-- Announcements from the Administrator (shown on the home page)
create table if not exists public.announcements (
  id          bigint generated always as identity primary key,
  text        text        not null,
  created_at  timestamptz not null default now()
);

-- Agricultural office directory
create table if not exists public.offices (
  id        bigint generated always as identity primary key,
  name      text not null,
  district  text not null,
  address   text not null default '',
  phone     text not null default '',
  email     text not null default '',
  hours     text not null default ''
);

-- Helpful indexes
create index if not exists idx_alerts_user     on public.price_alerts (user_id);
create index if not exists idx_articles_author on public.articles (author_id);
create index if not exists idx_questions_user  on public.questions (user_id);
create index if not exists idx_answers_q       on public.answers (question_id);
create index if not exists idx_crops_user      on public.crops (user_id);
create index if not exists idx_notes_user      on public.notifications (user_id, read);

-- ------------------------------------------------------------
-- Security: turn on Row Level Security for every table and add NO policies.
-- The browser (anon key) can then read nothing. Only the Node server, which
-- uses the service_role key, can read and write. All permission checks
-- (role, ownership, deactivated accounts) are enforced in server/index.js.
-- ------------------------------------------------------------
alter table public.users          enable row level security;
alter table public.prices         enable row level security;
alter table public.price_alerts   enable row level security;
alter table public.articles       enable row level security;
alter table public.questions      enable row level security;
alter table public.answers        enable row level security;
alter table public.crops          enable row level security;
alter table public.notifications  enable row level security;
alter table public.announcements  enable row level security;
alter table public.offices        enable row level security;
