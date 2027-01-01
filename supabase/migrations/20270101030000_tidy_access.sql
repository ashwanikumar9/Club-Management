-- Small things Supabase's own advisor pointed out.

-- These answer "may I?" for the signed-in person. Signed out, the answer is always no, so there is no reason
-- for somebody signed out to be able to ask.
revoke execute on function public.owns_player(text) from public, anon;
revoke execute on function public.can_edit_player(text) from public, anon;
revoke execute on function public.can_manage_event(text, text) from public, anon;
revoke execute on function public.meet_registration_open(text, text) from public, anon;
grant execute on function public.owns_player(text) to authenticated;
grant execute on function public.can_edit_player(text) to authenticated;
grant execute on function public.can_manage_event(text, text) to authenticated;
grant execute on function public.meet_registration_open(text, text) to authenticated;

-- A function without a fixed search path can be pointed at somebody else's table of the same name.
alter function private.report_secret() set search_path = '';

-- Merging two player cards looks them up by this column.
create index if not exists dim_player_merged_into on public.dim_player (merged_into);
