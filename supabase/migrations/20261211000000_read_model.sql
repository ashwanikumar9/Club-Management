-- Read model for queries across matches (requirements B1-B2).
--
-- The documents table stays the source of truth: it is what the scorer writes to and what realtime
-- pushes between devices. These tables are a projection of it, written when a match closes and
-- re-runnable over the whole archive whenever this schema changes. Nothing here is authoritative, so
-- dropping and rebuilding it is always safe.

create table if not exists public.fact_match (
  match_id text primary key,
  sport text not null,
  format text not null,
  status text not null,
  title text not null default '',
  venue text not null default '',
  organiser text not null,
  tournament_id text,
  tournament_label text,
  tie_id text,
  winner_side text check (winner_side in ('A', 'B')),
  sets_won_a integer not null default 0,
  sets_won_b integer not null default 0,
  outcome_type text check (outcome_type in ('retired', 'walkover', 'no_result')),
  -- Tier is decided by the integrity rules, not by the match document, so that a match cannot claim a
  -- standing its tournament does not have.
  tier text not null default 'casual' check (tier in ('official', 'club', 'casual')),
  corrected boolean not null default false,
  created_at timestamptz,
  started_at timestamptz,
  closed_at timestamptz,
  projected_at timestamptz not null default now()
);

create table if not exists public.fact_match_side (
  match_id text not null references public.fact_match (match_id) on delete cascade,
  side text not null check (side in ('A', 'B')),
  name text not null,
  entry_id text,
  card_ids text[] not null default '{}',
  player_names text[] not null default '{}',
  won boolean not null default false,
  points_for integer not null default 0,
  points_against integer not null default 0,
  sets_won integer not null default 0,
  primary key (match_id, side)
);

create table if not exists public.fact_point (
  match_id text not null references public.fact_match (match_id) on delete cascade,
  event_id text not null,
  ordinal integer not null,
  set_index integer not null,
  side text not null check (side in ('A', 'B')),
  points integer not null,
  score_a integer not null,
  score_b integer not null,
  action_key text,
  action_credit text check (action_credit in ('winner', 'error')),
  actor_card_id text,
  actor_name text,
  created_at timestamptz,
  created_by text,
  primary key (match_id, event_id)
);

create table if not exists public.dim_player (
  card_id text primary key,
  name text not null,
  -- Set when this card has been merged into another (B5). Queries follow it so a merged player's
  -- history stays whole without rewriting every fact row.
  merged_into text references public.dim_player (card_id),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create table if not exists public.fact_match_player (
  match_id text not null references public.fact_match (match_id) on delete cascade,
  card_id text not null references public.dim_player (card_id) on delete cascade,
  side text not null check (side in ('A', 'B')),
  primary key (match_id, card_id)
);

create index if not exists fact_match_tournament on public.fact_match (tournament_id);
create index if not exists fact_match_closed on public.fact_match (closed_at desc);
create index if not exists fact_point_actor on public.fact_point (actor_card_id);
create index if not exists fact_match_player_card on public.fact_match_player (card_id);

-- Read-only to everyone, like the documents they are derived from. Only the server writes here, so no
-- insert or update policy is granted to authenticated users at all.
alter table public.fact_match enable row level security;
alter table public.fact_match_side enable row level security;
alter table public.fact_point enable row level security;
alter table public.dim_player enable row level security;
alter table public.fact_match_player enable row level security;

create policy "Anyone can read match facts" on public.fact_match for select using (true);
create policy "Anyone can read side facts" on public.fact_match_side for select using (true);
create policy "Anyone can read point facts" on public.fact_point for select using (true);
create policy "Anyone can read players" on public.dim_player for select using (true);
create policy "Anyone can read match players" on public.fact_match_player for select using (true);

-- Resolves a card id through any merges, so a career query never has to know a merge happened.
create or replace function public.canonical_card(id text) returns text
language sql stable
set search_path = ''
as $$
  with recursive chain as (
    select card_id, merged_into from public.dim_player where card_id = id
    union all
    select p.card_id, p.merged_into from public.dim_player p join chain c on p.card_id = c.merged_into
  )
  select card_id from chain where merged_into is null limit 1
$$;
