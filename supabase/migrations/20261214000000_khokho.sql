-- Kho-kho matches as their own collection.
--
-- Third scoring family, third document shape: a kho-kho match is a turn-by-turn log of runners put
-- out, which is neither a point log nor a raid log. Same reasoning as kabaddi — mixing it into
-- `matches` would mean every reader discriminating before it could trust what it had.
--
-- The permission rules are the same as for every other document: organiser or listed scorer may
-- write, anyone may read. Those live in the `can_write` policy on `documents` and need nothing here.
--
-- This constraint is why the migration exists at all. Without it, kho-kho scores perfectly in
-- prototype mode and every single write to a real database is refused by a check violation, which
-- the browser swallows as a failed sync. A new collection is never just application code.

alter table public.documents drop constraint if exists documents_collection_check;
alter table public.documents
  add constraint documents_collection_check
  check (collection in ('matches', 'tournaments', 'ties', 'players', 'meets', 'teams', 'kabaddi', 'khokho'));
