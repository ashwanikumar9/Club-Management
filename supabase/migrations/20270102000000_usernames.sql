-- People are known by their name. Their mobile number and email stay private.
--
-- Until now a person's identity was the number or email they sign in with, and that identity is written into
-- everything they touch: the organiser of a match, its scorers, whoever scored each point. Records can be read
-- by anybody, so every point scored published the scorer's address. Two screens printed it as well.
--
-- Now a person is a random id, and records hold only the id. What the id stands for is in a private table that
-- no one can read through the app or around it: the number or email they sign in with, the username others type
-- to add them, and their name. Only the name is ever given out, and only for an id that somebody already has,
-- so there is no list of people to copy. Names and usernames change without touching a single record.

-- ------------------------------------------------------------------------------------------------ people

create table private.people (
  id text primary key default 'u_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),
  -- "+919876543210" or "riya@example.com", as the sign-in gives it.
  contact text not null unique,
  -- What others type to add them. Null until they first sign in.
  username text unique check (username ~ '^[a-z0-9_.]{3,20}$' and username ~ '[a-z]'),
  -- What everybody sees.
  name text,
  -- False until the person has given their name themselves, so the app knows to ask.
  chosen boolean not null default false,
  invited_by text,
  created_at timestamptz not null default now()
);

-- A username somebody gave up is kept for a while, so nobody can take it and be mistaken for them.
create table private.old_usernames (
  username text primary key,
  person text not null references private.people (id) on delete cascade,
  released_at timestamptz not null default now()
);

-- Adding people by number tells you whose number it is, so it is counted.
create table private.lookups (person text not null, kind text not null, at timestamptz not null default now());
create index lookups_person on private.lookups (person, kind, at);

-- Counts one lookup, and refuses the one that is too many. Enough for a whole sports day, and far too few to
-- work through a list of numbers.
create or replace function private.count_lookup(who text, what text, most integer) returns void
language plpgsql volatile
set search_path = ''
as $$
begin
  delete from private.lookups l where l.at < now() - interval '1 day';
  if (select count(*) from private.lookups l where l.person = who and l.kind = what and l.at > now() - interval '1 hour') >= most then
    raise exception 'That is a lot of people in one hour. Try again a little later.';
  end if;
  insert into private.lookups (person, kind) values (who, what);
end
$$;

-- The number or email on the signed-in person's own token.
create or replace function public.my_contact() returns text
language sql stable
set search_path = ''
as $$
  select case
    when coalesce(auth.jwt() ->> 'email', '') <> '' then lower(auth.jwt() ->> 'email')
    when coalesce(auth.jwt() ->> 'phone', '') <> '' then '+' || ltrim(auth.jwt() ->> 'phone', '+')
    else null
  end
$$;

-- Who is asking, as records know them. Every rule in this database is written in terms of this, so changing it
-- here changes all of them together.
create or replace function public.my_identity() returns text
language sql stable security definer
set search_path = ''
as $$
  select p.id from private.people p where p.contact = public.my_contact()
$$;

-- A first username, until they choose one. Random: nothing about the person is in it.
create or replace function private.spare_username() returns text
language plpgsql volatile
set search_path = ''
as $$
declare
  fresh text;
begin
  loop
    fresh := 'player_' || substr(translate(md5(gen_random_uuid()::text), '0123456789', 'ghjkmnpqrs'), 1, 6);
    exit when not exists (select 1 from private.people p where p.username = fresh);
  end loop;
  return fresh;
end
$$;

-- What is wrong with a username, or null.
create or replace function private.username_problem(name text) returns text
language sql immutable
set search_path = ''
as $$
  select case
    when name !~ '^[a-z0-9_.]{3,20}$' then 'Use 3 to 20 letters, numbers, dots or underscores.'
    when name !~ '[a-z]' then 'Use at least one letter.'
    when name ~ '[0-9]{6}' or length(regexp_replace(name, '[^0-9]', '', 'g')) > 7 then 'That looks like a phone number. Choose something else.'
    when name ~ '^(admin|administrator|khelfolio|organiser|organizer|referee|umpire|scorer|support|help|official|moderator|system|null|undefined|you|me|everyone)$' then 'That name is reserved. Choose another.'
    else null
  end
$$;

-- A name as it is kept: no spaces to spare.
create or replace function private.tidy_name(name text) returns text
language sql immutable
set search_path = ''
as $$
  select btrim(regexp_replace(coalesce(name, ''), '[ \t\r\n]+', ' ', 'g'))
$$;

-- What is wrong with a name, or null. Names are shown to everybody, in any script, so this looks for what should
-- not be published by mistake, and for characters that would make one name look like another.
create or replace function private.name_problem(name text) returns text
language sql immutable
set search_path = ''
as $$
  select case
    when name ~ '@|://|www\.' or name ~ '[0-9०-९]{5}' or length(regexp_replace(name, '[^0-9०-९]', '', 'g')) > 5 then 'Everyone sees this, so leave out numbers, emails and links.'
    when name ~ '[\u0001-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069<>]' then 'Leave out symbols.'
    when length(regexp_replace(name, '[\u0001-\u0040\u005b-\u0060\u007b-\u007f०-९]', '', 'g')) < 2 then 'Enter your name.'
    when length(name) > 40 then 'Use 40 letters or fewer.'
    when lower(name) ~ '^(khelfolio|invited|admin$|administrator$|official$|system$|support$|moderator$|organiser$|organizer$|referee$|umpire$|scorer$|null$|undefined$|you$|someone$|everyone$|name not added$)' then 'Enter your own name.'
    else null
  end
$$;

-- The name on a person's own player card, which is public already. Used until they give one themselves.
create or replace function private.card_name(c text) returns text
language sql stable
set search_path = ''
as $$
  select n.name from (
    select private.tidy_name(d.data ->> 'name') as name
    from public.player_contacts k
    join public.documents d on d.collection = 'players' and d.id = k.player_id
    where k.contact = c and coalesce(d.data ->> 'hidden', 'false') <> 'true'
    order by k.created_at
    limit 1
  ) n
  where private.name_problem(n.name) is null
$$;

-- Who I am: makes the person the first time they sign in.
create or replace function public.ensure_me() returns table (person text, handle text, full_name text, picked boolean)
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  c text := public.my_contact();
begin
  if c is null then
    raise exception 'Sign in first.';
  end if;
  insert into private.people (contact) values (c) on conflict (contact) do nothing;
  update private.people p set username = private.spare_username() where p.contact = c and p.username is null;
  update private.people p set name = private.card_name(c) where p.contact = c and p.name is null and private.card_name(c) is not null;
  return query select p.id, p.username, p.name, p.chosen from private.people p where p.contact = c;
end
$$;

-- Saves my name, and the username others add me by. An empty username keeps the one I have.
create or replace function public.save_profile(full_name text, wanted text) returns table (handle text, saved_name text)
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  who text;
  before text;
  known boolean;
  shown text := private.tidy_name(full_name);
  uname text := lower(regexp_replace(btrim(coalesce(wanted, '')), '^@', ''));
  problem text := private.name_problem(shown);
begin
  select e.person, e.handle, e.picked into who, before, known from public.ensure_me() e;
  if problem is not null then
    raise exception '%', problem;
  end if;
  if uname <> '' and uname <> before then
    problem := private.username_problem(uname);
    if problem is not null then
      raise exception '%', problem;
    end if;
    if exists (select 1 from private.people p where p.username = uname)
      or exists (select 1 from private.old_usernames o where o.username = uname and o.person <> who and o.released_at > now() - interval '90 days')
    then
      raise exception '@% is taken. Try another.', uname;
    end if;
    begin
      update private.people p set username = uname where p.id = who;
    exception when unique_violation then
      raise exception '@% is taken. Try another.', uname;
    end;
    if known then
      insert into private.old_usernames (username, person) values (before, who)
      on conflict (username) do update set person = excluded.person, released_at = now();
    end if;
    delete from private.old_usernames o where o.username = uname;
  end if;
  update private.people p set name = shown, chosen = true where p.id = who;
  return query select p.username, p.name from private.people p where p.id = who;
end
$$;

-- The names behind ids that are already in somebody's hands, from a record. Nothing else about them, and no way
-- to ask for everybody. Somebody who was added and has not signed in yet has no name to give.
create or replace function public.names_of(ids text[]) returns table (person text, full_name text, joined boolean)
language sql stable security definer
set search_path = ''
as $$
  select p.id, case when p.username is not null then p.name end, p.username is not null
  from private.people p
  where p.id = any (ids[1:200])
$$;

-- The person behind a username, a mobile number or an email, so they can be given access. Somebody who has never
-- signed in is given an id now and finds the access waiting when they do. Only the id comes back.
create or replace function public.find_person(key text) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  who text := public.my_identity();
  k text := lower(trim(coalesce(key, '')));
  hit text;
begin
  if who is null then
    raise exception 'Sign in first.';
  end if;
  if k like '@%' then
    perform private.count_lookup(who, 'username', 300);
    select p.id into hit from private.people p where p.username = substr(k, 2);
    if hit is null then
      raise exception 'Nobody has the username %. Check the spelling, or add them by mobile number.', k;
    end if;
    return hit;
  end if;
  if k !~ '^\+[0-9]{8,15}$' and k !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Enter a username, mobile number or email.';
  end if;
  perform private.count_lookup(who, 'person', 100);
  insert into private.people (contact, invited_by) values (k, who) on conflict (contact) do nothing;
  select p.id into hit from private.people p where p.contact = k;
  return hit;
end
$$;

revoke execute on function public.ensure_me() from public, anon;
revoke execute on function public.save_profile(text, text) from public, anon;
revoke execute on function public.find_person(text) from public, anon;
grant execute on function public.ensure_me() to authenticated;
grant execute on function public.save_profile(text, text) to authenticated;
grant execute on function public.names_of(text[]) to anon, authenticated;
grant execute on function public.find_person(text) to authenticated;
revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;

-- --------------------------------------------------------------------- rules that really are about a number

-- A player card belongs to whoever signs in with a number on it, so these compare numbers, not people.
create or replace function public.owns_player(pid text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.my_contact() is not null and exists (
    select 1 from public.player_contacts c where c.player_id = pid and c.contact = public.my_contact()
  )
$$;

drop policy "Contacts are visible to whoever added them and to the player" on public.player_contacts;
create policy "Contacts are visible to whoever added them and to the player"
  on public.player_contacts for select to authenticated
  using (added_by = public.my_identity() or contact = public.my_contact());

-- The player card registered to a number, so a squad typed in by number uses the cards that exist. It tells
-- whoever asks which player a number belongs to, so it is counted too. An event of 30 teams is about 400.
create or replace function public.find_player(contact_key text) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if public.my_identity() is null then
    raise exception 'Sign in first.';
  end if;
  perform private.count_lookup(public.my_identity(), 'player', 600);
  return (select c.player_id from public.player_contacts c where c.contact = contact_key order by c.created_at limit 1);
end
$$;

-- A year of birth was part of the public player card. It is between the player and whoever made the card.
create table public.player_details (
  player_id text primary key,
  birth_year integer check (birth_year between 1900 and 2100),
  updated_at timestamptz not null default now()
);
alter table public.player_details enable row level security;
create policy "The player and the card's creator keep private details"
  on public.player_details for all to authenticated
  using (public.can_edit_player(player_id))
  with check (public.can_edit_player(player_id));

create or replace function public.report_recipients(secret text)
returns table (identity text, email text, card_ids text[])
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.secret_ok(secret) then raise exception 'Not allowed.'; end if;
  return query
    select r.identity, r.email,
           array(
             select distinct c.player_id from public.player_contacts c
             join private.people p on p.contact = c.contact
             where p.id = r.identity
           )
    from public.report_settings r
    where r.monthly;
end
$$;

-- A team's invite link had its code inside the public team record. It joins the scoring links, which only the
-- people who run a record can read.
create or replace function public.join_team(team_id text, invite_code text, card_id text, player_name text) returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  doc jsonb;
  new_version integer;
begin
  if public.my_identity() is null then
    raise exception 'Sign in first.';
  end if;
  if not public.owns_player(card_id) then
    raise exception 'You can only join with your own player card.';
  end if;
  select d.data into doc from public.documents d where d.collection = 'teams' and d.id = team_id for update;
  if doc is null or not exists (
    select 1 from public.scorer_links l where l.collection = 'teams' and l.doc_id = team_id and l.code = invite_code
  ) then
    raise exception 'This invite link is no longer valid. Ask the captain for a new one.';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(doc -> 'players', '[]'::jsonb)) as p(m) where p.m ->> 'cardId' = card_id) then
    select d.version into new_version from public.documents d where d.collection = 'teams' and d.id = team_id;
    return new_version;
  end if;
  update public.documents d
  set data = jsonb_set(
        doc,
        '{players}',
        coalesce(doc -> 'players', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
          'cardId', card_id,
          'name', left(trim(player_name), 80),
          'joinedAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        ))
      ),
      version = d.version + 1
  where d.collection = 'teams' and d.id = team_id
  returning d.version into new_version;
  return new_version;
end
$$;

-- ------------------------------------------------------------------------------- converting what is there

-- The id for a contact found in an old record. Somebody who ran a match is a person whether or not they still
-- sign in.
create function pg_temp.person_for(c text) returns text
language plpgsql volatile
as $$
declare
  hit text;
begin
  insert into private.people (contact) values (lower(c)) on conflict (contact) do nothing;
  select p.id into hit from private.people p where p.contact = lower(c);
  return hit;
end
$$;

create function pg_temp.is_contact(s text) returns boolean
language sql immutable
as $$ select s ~ '^\+[0-9]{8,15}$' or s ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' $$;

-- Only the fields that hold a person are touched. An address an organiser wrote into the notes of their own
-- event is theirs to publish and stays.
create function pg_temp.without_contacts(v jsonb, k text) returns jsonb
language plpgsql volatile
as $$
declare
  s text;
  word text;
begin
  case jsonb_typeof(v)
    when 'object' then
      return (
        select coalesce(jsonb_object_agg(e.key, pg_temp.without_contacts(e.value, e.key)), '{}'::jsonb)
        from jsonb_each(v) e
        where e.key not in ('contact', 'contactHints', 'birthYear', 'inviteCode', 'scorerCode')
      );
    when 'array' then
      return (
        select coalesce(jsonb_agg(pg_temp.without_contacts(e.value, k) order by e.n), '[]'::jsonb)
        from jsonb_array_elements(v) with ordinality e(value, n)
      );
    when 'string' then
      s := v #>> '{}';
      if k in ('organiser', 'scorers', 'admins', 'user', 'by', 'addedBy', 'createdBy', 'undoneBy', 'deletedBy', 'closedBy', 'decidedBy', 'editedBy', 'activeScorer', 'from', 'to', 'captain')
        and pg_temp.is_contact(s)
      then
        return to_jsonb(pg_temp.person_for(s));
      end if;
      -- "9876543210 gave scoring access to ..." in a match's change log.
      if k = 'summary' then
        for word in select distinct m[1] from regexp_matches(s, '(\+[0-9]{8,15}|[^@[:space:](),]+@[^@[:space:](),]+\.[a-zA-Z]{2,})', 'g') m loop
          s := replace(s, word, pg_temp.person_for(word));
        end loop;
        return to_jsonb(s);
      end if;
      return v;
    else
      return v;
  end case;
end
$$;

-- Everybody with an account is a person from the start, with the name on their player card if they have one.
insert into private.people (contact)
select distinct case when coalesce(u.email, '') <> '' then lower(u.email) else '+' || ltrim(u.phone, '+') end
from auth.users u
where coalesce(u.email, '') <> '' or coalesce(u.phone, '') <> ''
on conflict (contact) do nothing;
update private.people p set username = private.spare_username(), name = private.card_name(p.contact);

-- Team codes move before they are dropped from the record. Old links keep working.
insert into public.scorer_links (collection, doc_id, code, created_by)
select 'teams', d.id, d.data ->> 'inviteCode', pg_temp.person_for(d.data ->> 'organiser')
from public.documents d
where d.collection = 'teams' and length(coalesce(d.data ->> 'inviteCode', '')) between 12 and 64 and pg_temp.is_contact(d.data ->> 'organiser')
on conflict (collection, doc_id) do nothing;

insert into public.player_details (player_id, birth_year)
select d.id, (d.data ->> 'birthYear')::integer
from public.documents d
where d.collection = 'players' and (d.data ->> 'birthYear') ~ '^(19|20)[0-9]{2}$'
on conflict (player_id) do nothing;

-- The guard exists to stop an organiser being changed. This is the one time it has to be. Versions are left
-- alone: every phone takes the database's copy of a record it has not changed, so the old one goes from there too.
alter table public.documents disable trigger guard_document;
update public.documents d set data = pg_temp.without_contacts(d.data, '');
alter table public.documents enable trigger guard_document;

update public.player_contacts c set added_by = pg_temp.person_for(c.added_by) where pg_temp.is_contact(c.added_by);
update public.scorer_links l set created_by = pg_temp.person_for(l.created_by) where pg_temp.is_contact(l.created_by);
update public.report_settings r set identity = pg_temp.person_for(r.identity) where pg_temp.is_contact(r.identity);
update public.fact_match f set organiser = pg_temp.person_for(f.organiser) where pg_temp.is_contact(f.organiser);
update public.fact_point f set created_by = pg_temp.person_for(f.created_by) where pg_temp.is_contact(f.created_by);

-- A registration is private to the captain and the organiser, who has to be able to ring them. The captain
-- becomes a person like everybody else and their number moves to the contact line.
update public.registrations r
set data = jsonb_set(
      pg_temp.without_contacts(r.data, ''),
      '{contact}',
      to_jsonb(concat_ws(' · ', r.captain, nullif(r.data ->> 'contact', '')))
    ),
    captain = pg_temp.person_for(r.captain)
where pg_temp.is_contact(r.captain);

-- --------------------------------------------------------------------------- and keeping it that way

-- Whatever the app sends, including an old copy still open on somebody's phone.
create or replace function public.keep_contacts_out() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  body text := new.data::text;
begin
  if body ~ '"(organiser|user|by|addedBy|createdBy|undoneBy|deletedBy|closedBy|decidedBy|editedBy|activeScorer|from|to|captain)": "(\+[0-9]{8,15}|[^"@ ]+@[^"@ ]+)"'
    or body ~ '"(scorers|admins)": \[[^]]*"(\+[0-9]{8,15}|[^"@ ]+@[^"@ ]+)"'
    or body ~ '"summary": "[^"]*\+[0-9]{8,15}'
    or body ~ '"(contact|contactHints|birthYear|inviteCode|scorerCode)":'
  then
    raise exception 'This would publish a private detail. Reload the page to get the latest version, then try again.' using errcode = '42501';
  end if;
  return new;
end
$$;

revoke execute on function public.keep_contacts_out() from public, anon, authenticated;

create or replace trigger keep_contacts_out
  before insert or update on public.documents
  for each row execute function public.keep_contacts_out();

-- The conversion checks itself. If one contact were left, none of this would be applied.
do $$
begin
  if exists (
    select 1 from public.documents d
    where d.data::text ~ '"(organiser|user|by|addedBy|createdBy|undoneBy|deletedBy|closedBy|decidedBy|editedBy|activeScorer|from|to|captain)": "(\+[0-9]{8,15}|[^"@ ]+@[^"@ ]+)"'
      or d.data::text ~ '"(scorers|admins)": \[[^]]*"(\+[0-9]{8,15}|[^"@ ]+@[^"@ ]+)"'
      or d.data::text ~ '"(contact|contactHints|birthYear|inviteCode|scorerCode)":'
  ) then
    raise exception 'A contact was left in a public record.';
  end if;
end
$$;
