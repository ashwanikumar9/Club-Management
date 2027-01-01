-- Cricket and athletics as their own collections.
--
-- Fifth and sixth document shapes. Cricket is a ball-by-ball log over two innings, which is none of
-- a point log, a raid log, a turn log or a goal log. Athletics is not a match at all: it is a field
-- of athletes and a log of marks, with no two sides and no opponent.
--
-- Same reasoning as every collection before them — mixing either into `matches` would mean every
-- reader discriminating before it could trust what it had.
--
-- Permissions need nothing here. `can_write` reads `organiser` and `scorers` off the document rather
-- than switching on the collection, and both new shapes carry both fields, so the existing policies
-- cover them unchanged. That is worth stating because it is the kind of thing that looks like an
-- omission later: there is genuinely nothing to add.
--
-- As with football, this constraint is the whole migration and the whole reason it exists. Without
-- it the app scores a cricket match or an athletics event perfectly in prototype mode while Postgres
-- refuses every write and the browser swallows it as a failed sync. That is exactly how kho-kho
-- shipped broken, and it is why each new collection now gets a remote journey that asserts the row
-- really landed rather than trusting the screen.

alter table public.documents drop constraint if exists documents_collection_check;
alter table public.documents
  add constraint documents_collection_check
  check (collection in ('matches', 'tournaments', 'ties', 'players', 'meets', 'teams', 'kabaddi', 'khokho', 'football', 'cricket', 'athletics'));
