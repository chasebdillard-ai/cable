-- ============================================================================
-- CABLE PAY-PER-VIEW (PPV) — ZERO-TRUST SECURITY SCHEMA
-- Project: cubbuiahnhgfpdeubldu.supabase.co
-- Run in Supabase Dashboard -> SQL Editor (or `supabase db push`).
--
-- Security invariants:
--   1. Public viewers can ONLY read safe event metadata via `ppv_events_public`.
--   2. `ppv_streams` (private HLS / Cloudflare Stream UIDs) has RLS enabled with
--      ZERO policies for anon/authenticated — ONLY service_role Edge Functions can read it.
--   3. `ppv_entitlements` is READ-ONLY for the owning user; ONLY service_role
--      (specifically `ppv-webhook` after verified Stripe HMAC-SHA256) can insert/update.
--   4. `ppv_sessions` caps concurrent streams per ticket (default: 2 active devices).
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Public-safe PPV event catalog (NO stream URLs here!)
create table if not exists public.ppv_events (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug ~ '^[a-z0-9-]+$'),
  channel_num integer not null default 500 check (channel_num between 500 and 598),
  title text not null,
  subtitle text not null default '',
  description text not null default '',
  poster_url text not null default '',
  price_cents integer not null check (price_cents >= 100 and price_cents <= 25000),
  currency text not null default 'usd',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  replay_until timestamptz not null,
  max_devices integer not null default 2 check (max_devices between 1 and 5),
  status text not null default 'draft' check (status in ('draft', 'upcoming', 'live', 'replay', 'archived')),
  external_order_url text not null default '',
  partner_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Strictly private stream secrets (NEVER exposed to browser / anon / authenticated!)
create table if not exists public.ppv_streams (
  event_id uuid primary key references public.ppv_events(id) on delete cascade,
  provider text not null default 'cloudflare_stream' check (provider in ('cloudflare_stream', 'mux', 'direct_hls')),
  -- For Cloudflare Stream: the 32-char Video/Live Input UID (requires signed RS256 token!)
  -- For Mux: Playback ID (signed)
  -- For direct_hls: private tokenized origin URL (only recommended for testing)
  stream_uid text not null,
  customer_subdomain text not null default '',
  updated_at timestamptz not null default now()
);

-- 3. Verified purchase entitlements (written ONLY by verified Stripe webhook!)
create table if not exists public.ppv_entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null references public.ppv_events(id) on delete cascade,
  stripe_checkout_session_id text unique not null,
  stripe_payment_intent_id text,
  amount_cents integer not null,
  currency text not null default 'usd',
  status text not null default 'paid' check (status in ('paid', 'refunded', 'disputed', 'revoked')),
  purchased_at timestamptz not null default now(),
  expires_at timestamptz not null,
  unique (user_id, event_id)
);

create index if not exists idx_ppv_entitlements_user on public.ppv_entitlements (user_id, status);
create index if not exists idx_ppv_entitlements_pi on public.ppv_entitlements (stripe_payment_intent_id);

-- 4. Active playback device tracker (prevents credential sharing across dozens of TVs)
create table if not exists public.ppv_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null references public.ppv_events(id) on delete cascade,
  device_id text not null,
  device_label text not null default 'Cable Device',
  last_seen timestamptz not null default now(),
  unique (user_id, event_id, device_id)
);

create index if not exists idx_ppv_sessions_lookup on public.ppv_sessions (user_id, event_id, last_seen desc);

-- 5. Immutable audit trail for purchases, refunds, disputes, and stream minting
create table if not exists public.ppv_audit_log (
  id bigserial primary key,
  event_type text not null,
  user_id uuid,
  event_id uuid,
  stripe_ref text,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Safe public view (only non-draft, non-archived events)
create or replace view public.ppv_events_public as
select
  id, slug, channel_num, title, subtitle, description, poster_url,
  price_cents, currency, starts_at, ends_at, replay_until, max_devices, status,
  external_order_url, partner_name
from public.ppv_events
where status in ('upcoming', 'live', 'replay')
order by channel_num asc, starts_at asc;

-- ============================================================================
-- ROW LEVEL SECURITY (STRICT ZERO-TRUST)
-- ============================================================================
alter table public.ppv_events enable row level security;
alter table public.ppv_streams enable row level security;
alter table public.ppv_entitlements enable row level security;
alter table public.ppv_sessions enable row level security;
alter table public.ppv_audit_log enable row level security;

-- Public & signed-in viewers can read published events only
drop policy if exists "ppv_events_public_read" on public.ppv_events;
create policy "ppv_events_public_read" on public.ppv_events
  for select to anon, authenticated
  using (status in ('upcoming', 'live', 'replay'));

-- Signed-in viewers can ONLY read their own entitlements (NEVER insert/update/delete!)
drop policy if exists "ppv_entitlements_own_read" on public.ppv_entitlements;
create policy "ppv_entitlements_own_read" on public.ppv_entitlements
  for select to authenticated
  using (auth.uid() = user_id);

-- NOTE: Intentionally NO policies on `ppv_streams`, `ppv_sessions`, or `ppv_audit_log`
-- for `anon` or `authenticated`. Postgres denies all access by default except `service_role`.

grant select on public.ppv_events_public to anon, authenticated;
grant select on public.ppv_events to anon, authenticated;
grant select on public.ppv_entitlements to authenticated;

-- ============================================================================
-- EXAMPLE DRAFT EVENT (stays hidden until you set status = 'upcoming' or 'live')
-- ============================================================================
insert into public.ppv_events (
  slug, channel_num, title, subtitle, description, poster_url,
  price_cents, currency, starts_at, ends_at, replay_until, status
) values (
  'cable-main-event-demo',
  500,
  'Cable Main Event — Live Special',
  'Live HD Broadcast + 72-Hour On Demand Replay',
  'Replace this draft with your first licensed live PPV event, attach a Cloudflare Stream UID in ppv_streams, and switch status to upcoming or live.',
  'https://chasebdillard-ai.github.io/cable/og.png',
  1499,
  'usd',
  now() + interval '7 days',
  now() + interval '7 days 4 hours',
  now() + interval '10 days',
  'draft'
) on conflict (slug) do nothing;
