-- Let authenticated users delete only their own journey (enforced by the existing RLS policy).
grant delete on public.journeys to authenticated;
