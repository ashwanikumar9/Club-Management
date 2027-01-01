-- Two things no version of the app should be able to do, whatever it sends.
--
-- 1. Change who a record belongs to. `can_write` lets a scorer update a match, and checks the new row as
--    well as the old one; but a scorer who writes their own name as the organiser passes both checks.
--    They then own the match, can remove everybody else from it, and can delete it. Nothing in the app
--    ever changes an organiser, so the database simply refuses.
--
-- 2. Go backwards. Every save carries a version one higher than the copy it was made from. An ordinary
--    change is already checked against the stored version, but a whole-document save is an upsert and was
--    not: a phone that had been out of signal could put back the match as it was an hour ago, over the
--    top of everything scored since. The same version again is allowed only if it is the same document,
--    which is what a repeated request after a lost reply looks like.
--
-- The time of the change is also taken from the database rather than from the phone, whose clock may be
-- wrong.

create or replace function public.guard_document() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.data ->> 'organiser' is distinct from old.data ->> 'organiser' then
    raise exception 'The organiser of a record cannot be changed.' using errcode = '42501';
  end if;
  if new.version < old.version or (new.version = old.version and new.data is distinct from old.data) then
    raise exception 'This was changed on another device since this copy was made.' using errcode = '40001';
  end if;
  new.updated_at := now();
  return new;
end
$$;

-- A trigger function is called by the trigger, never by a person.
revoke execute on function public.guard_document() from public, anon, authenticated;

create or replace trigger guard_document
  before update on public.documents
  for each row execute function public.guard_document();
