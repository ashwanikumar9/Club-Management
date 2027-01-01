-- Scoring links that work, and whose secret is a secret.
--
-- A scoring link lets a volunteer open one address and start scoring. It never worked against a real
-- database: the app added the person by changing the match, and the rules only let somebody change a match
-- they are already a scorer of. The page moved them on to the scoring screen, and then the save was refused.
--
-- The code in the link was also kept inside the match, and matches can be read by anybody. Simply allowing
-- the change would have let any signed-in person read the code of any match and add themselves to it.
--
-- So the code has a table of its own, which only the people already running the match can read, and
-- joining goes through a function that compares it without ever showing it.

create table public.scorer_links (
  collection text not null,
  doc_id text not null,
  code text not null check (length(code) between 12 and 64),
  created_by text not null,
  created_at timestamptz not null default now(),
  primary key (collection, doc_id)
);

-- Whether the signed-in person may write to a document, asked by name rather than by row.
create or replace function public.can_write_document(col text, doc text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.documents d
    where d.collection = col and d.id = doc and public.can_write(d.data)
  )
$$;

revoke execute on function public.can_write_document(text, text) from public, anon;
grant execute on function public.can_write_document(text, text) to authenticated;

alter table public.scorer_links enable row level security;

create policy "Whoever runs a match can see its scoring link"
  on public.scorer_links for select to authenticated
  using (public.can_write_document(collection, doc_id));

create policy "Whoever runs a match can make its scoring link"
  on public.scorer_links for insert to authenticated
  with check (created_by = public.my_identity() and public.can_write_document(collection, doc_id));

create policy "Whoever runs a match can replace its scoring link"
  on public.scorer_links for update to authenticated
  using (public.can_write_document(collection, doc_id))
  with check (created_by = public.my_identity() and public.can_write_document(collection, doc_id));

create policy "Whoever runs a match can remove its scoring link"
  on public.scorer_links for delete to authenticated
  using (public.can_write_document(collection, doc_id));

-- Adds the signed-in person to a match's scorers if the code is right. Returns the match's version.
create or replace function public.join_scoring(col text, doc_id text, invite_code text) returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  who text := public.my_identity();
  doc jsonb;
  current_version integer;
  entry jsonb;
begin
  if who is null then
    raise exception 'Sign in first.';
  end if;
  if col not in ('matches', 'kabaddi', 'khokho', 'football', 'cricket', 'athletics') then
    raise exception 'Only a match can be joined as a scorer.';
  end if;

  select d.data, d.version into doc, current_version
  from public.documents d
  where d.collection = col and d.id = join_scoring.doc_id
  for update;

  -- The same answer whether the match or the code is wrong, so the function cannot be used to find out which
  -- matches exist or which have a link.
  if doc is null or not exists (
    select 1 from public.scorer_links l
    where l.collection = col and l.doc_id = join_scoring.doc_id and l.code = invite_code
  ) then
    raise exception 'This scoring link is no longer valid. Ask the organiser for a new one.';
  end if;
  if public.can_write(doc) then
    return current_version;
  end if;
  if doc ->> 'status' = 'closed' then
    raise exception 'This match is closed.';
  end if;

  -- Cricket and athletics keep a plain list of people; the others also say who added them, and when.
  entry := case
    when col in ('cricket', 'athletics') then to_jsonb(who)
    else jsonb_build_object(
      'user', who,
      'addedBy', doc ->> 'organiser',
      'addedAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    )
  end;
  doc := jsonb_set(doc, '{scorers}', coalesce(doc -> 'scorers', '[]'::jsonb) || jsonb_build_array(entry));
  doc := jsonb_set(doc, '{version}', to_jsonb(current_version + 1));

  update public.documents d
  set data = doc, version = current_version + 1
  where d.collection = col and d.id = join_scoring.doc_id;
  return current_version + 1;
end
$$;

revoke execute on function public.join_scoring(text, text, text) from public, anon;
grant execute on function public.join_scoring(text, text, text) to authenticated;

-- A link goes when its match does.
create or replace function public.drop_scorer_link() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.scorer_links l where l.collection = old.collection and l.doc_id = old.id;
  return old;
end
$$;

revoke execute on function public.drop_scorer_link() from public, anon, authenticated;

create or replace trigger drop_scorer_link
  after delete on public.documents
  for each row execute function public.drop_scorer_link();
