-- Football matches as their own collection.
--
-- Fourth scoring family, fourth document shape: a football match is a log of goals, cards and
-- substitutions over periods, which is none of a point log, a raid log or a turn log. Same reasoning
-- as kabaddi and kho-kho — mixing it into `matches` would mean every reader discriminating before it
-- could trust what it had.
--
-- The permission rules are the same as for every other document (organiser or listed scorer may
-- write, anyone may read) and live in the `can_write` policy, so nothing is needed for them here.
--
-- This constraint is the whole migration, and the whole reason the migration exists: without it the
-- app scores football perfectly in prototype mode and Postgres refuses every single write, which the
-- browser swallows as a failed sync. That is exactly how kho-kho shipped broken.

alter table public.documents drop constraint if exists documents_collection_check;
alter table public.documents
  add constraint documents_collection_check
  check (collection in ('matches', 'tournaments', 'ties', 'players', 'meets', 'teams', 'kabaddi', 'khokho', 'football'));
