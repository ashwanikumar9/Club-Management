-- A match nobody has touched for an hour closes by itself. Any open app that may write to it does the closing,
-- and decides by its own clock. A phone whose clock is wrong would close a match in the middle of play, so the
-- database, whose clock is right, refuses until the match really has been quiet for that long. A few minutes
-- are allowed for the difference between when something was scored and when it got here.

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
  if new.data ->> 'autoClosed' = 'true'
    and old.data ->> 'autoClosed' is distinct from 'true'
    and old.data ->> 'status' = 'live'
    and old.updated_at > now() - interval '50 minutes'
  then
    raise exception 'This match was changed less than an hour ago.' using errcode = '40001';
  end if;
  new.updated_at := now();
  return new;
end
$$;
