-- Kabaddi matches as their own collection.
--
-- Not stored alongside the rally matches: a kabaddi match is a different document with a raid log
-- rather than a point log, and mixing the two in one collection would mean every reader of
-- `matches` having to discriminate before it could trust the shape. The permission rules are the
-- same as for every other document — organiser or listed scorer may write, anyone may read.

alter table public.documents drop constraint if exists documents_collection_check;
alter table public.documents
  add constraint documents_collection_check
  check (collection in ('matches', 'tournaments', 'ties', 'players', 'meets', 'teams', 'kabaddi'));
