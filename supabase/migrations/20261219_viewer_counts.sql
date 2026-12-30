-- ============================================================================
-- CABLE LIVE VIEWER COUNTS (2026-12-19) - scalable aggregate, no Realtime fan-out
-- Project: cubbuiahnhgfpdeubldu.supabase.co
-- Run once in Supabase Dashboard -> SQL Editor (or `supabase db push`). Safe to re-run.
--
-- How it works
--   * Every screen (web, apps, Fire TV, Roku) calls ONE RPC, cable_hb(d, c), every ~45 s, on channel change and
--     on hide/leave (c = ''). It upserts one row per screen: (screen id -> channel, last seen).
--   * The same call returns the aggregated counts for ALL channels as one small JSON object:
--       {"at": <epoch ms the counts were computed>, "now": <epoch ms of this call>, "n": {"<channel id>": <screens>, ...}}
--     A screen counts on a channel while its last heartbeat is under 90 s old.
--   * The aggregate is recomputed at most once every 5 s (whoever calls first after 5 s recomputes it under a
--     try-lock; everyone else gets the cached object), so cost per call stays flat however many screens there are.
--   * Nothing is pushed to anyone: each screen pays for its own request only (linear, no fan-out).
--   * cable_counts() returns the same object without a heartbeat (Roku before it tunes, dashboards, tests).
--
-- Security: both tables have RLS on with NO policies and no grants to anon/authenticated, so the publishable key
-- can only reach them through these two SECURITY DEFINER functions, which validate and clamp their inputs.
-- ============================================================================

create table if not exists public.cable_viewers (
  dv   text primary key,                 -- random screen id (device id + tab id), no personal data
  ch   text not null,                    -- channel id the screen is on
  seen timestamptz not null default now()
);
create index if not exists cable_viewers_seen on public.cable_viewers (seen);

create table if not exists public.cable_viewer_counts (
  id     int primary key default 1 check (id = 1),
  counts jsonb not null default '{}'::jsonb,
  at     timestamptz not null default 'epoch'
);
insert into public.cable_viewer_counts (id) values (1) on conflict (id) do nothing;

alter table public.cable_viewers enable row level security;
alter table public.cable_viewer_counts enable row level security;
revoke all on public.cable_viewers, public.cable_viewer_counts from anon, authenticated;

-- Recompute the aggregate when it is older than 5 s (one caller at a time); return the current object.
create or replace function public.cable_counts()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare r public.cable_viewer_counts%rowtype;
begin
  select * into r from public.cable_viewer_counts where id = 1;
  if r.at < now() - interval '5 seconds' and pg_try_advisory_xact_lock(7140531) then
    -- prune long-gone screens now and then so the table stays the size of the live audience
    if random() < 0.05 then
      delete from public.cable_viewers where seen < now() - interval '10 minutes';
    end if;
    update public.cable_viewer_counts
       set counts = coalesce((select jsonb_object_agg(ch, n)
                                from (select ch, count(*)::int as n
                                        from public.cable_viewers
                                       where seen > now() - interval '90 seconds'
                                       group by ch) s), '{}'::jsonb),
           at = now()
     where id = 1
    returning * into r;
  end if;
  return jsonb_build_object('at', floor(extract(epoch from r.at) * 1000)::bigint,
                            'now', floor(extract(epoch from now()) * 1000)::bigint, 'n', r.counts);
end $$;

-- Heartbeat: d = screen id, c = channel id ('' or null = not watching a channel / leaving).
-- f = true returns the full cable_counts() object; f = false (a full-screen player that only needs its own
-- banner number) returns the same object with just channel c in it, to keep egress down.
drop function if exists public.cable_hb(text, text);
create or replace function public.cable_hb(d text, c text default '', f boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare r jsonb;
begin
  if d is not null and d ~ '^[A-Za-z0-9._-]{4,64}$' then
    if c is null or c = '' then
      delete from public.cable_viewers where dv = d;
    elsif c ~ '^[A-Za-z0-9._:-]{1,48}$' then
      insert into public.cable_viewers (dv, ch, seen) values (d, c, now())
      on conflict (dv) do update set ch = excluded.ch, seen = excluded.seen;
    end if;
  end if;
  r := public.cable_counts();
  if f is distinct from false or c is null or c = '' then return r; end if;
  return jsonb_build_object('at', r->'at', 'now', r->'now', 'n', jsonb_build_object(c, coalesce((r->'n'->>c)::int, 0)));
end $$;

revoke all on function public.cable_counts() from public;
revoke all on function public.cable_hb(text, text, boolean) from public;
grant execute on function public.cable_counts() to anon, authenticated;
grant execute on function public.cable_hb(text, text, boolean) to anon, authenticated;

notify pgrst, 'reload schema';
