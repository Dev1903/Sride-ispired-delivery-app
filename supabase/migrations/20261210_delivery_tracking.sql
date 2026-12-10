-- Apply once to support text-based requester tracking and traveller GPS updates.
alter table public.delivery_requests add column if not exists picked_up_at timestamptz;
alter table public.delivery_requests add column if not exists in_transit_at timestamptz;
alter table public.delivery_requests add column if not exists delivered_at timestamptz;

create or replace function public.set_delivery_milestone_timestamps()
returns trigger language plpgsql set search_path = public
as $$
begin
  if old.status is distinct from new.status then
    if new.status = 'picked_up' then new.picked_up_at := coalesce(new.picked_up_at, now()); end if;
    if new.status = 'in_transit' then new.in_transit_at := coalesce(new.in_transit_at, now()); end if;
    if new.status = 'delivered' then new.delivered_at := coalesce(new.delivered_at, now()); end if;
  end if;
  return new;
end;
$$;
drop trigger if exists delivery_timeline_timestamps on public.delivery_requests;
create trigger delivery_timeline_timestamps before update of status on public.delivery_requests
  for each row execute function public.set_delivery_milestone_timestamps();

create table if not exists public.delivery_tracking (
  request_id uuid primary key references public.delivery_requests(id) on delete cascade,
  traveller_id uuid not null references auth.users(id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m double precision,
  updated_at timestamptz not null default now()
);
alter table public.delivery_tracking enable row level security;
drop policy if exists "Participants read delivery tracking" on public.delivery_tracking;
create policy "Participants read delivery tracking" on public.delivery_tracking
  for select to authenticated using (exists (
    select 1 from public.delivery_requests r where r.id = request_id
      and (r.requester_id = (select auth.uid()) or r.traveller_id = (select auth.uid()))
  ));
drop policy if exists "Traveller shares own active delivery location" on public.delivery_tracking;
create policy "Traveller shares own active delivery location" on public.delivery_tracking
  for insert to authenticated with check (
    traveller_id = (select auth.uid()) and exists (
      select 1 from public.delivery_requests r where r.id = request_id
        and r.traveller_id = (select auth.uid()) and r.status in ('picked_up', 'in_transit')
    )
  );
drop policy if exists "Traveller updates own active delivery location" on public.delivery_tracking;
create policy "Traveller updates own active delivery location" on public.delivery_tracking
  for update to authenticated using (traveller_id = (select auth.uid()))
  with check (traveller_id = (select auth.uid()) and exists (
    select 1 from public.delivery_requests r where r.id = request_id
      and r.traveller_id = (select auth.uid()) and r.status in ('picked_up', 'in_transit')
  ));
grant select, insert, update on public.delivery_tracking to authenticated;

create or replace function public.clear_delivery_tracking_after_completion()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.status = 'delivered' and old.status is distinct from 'delivered' then
    delete from public.delivery_tracking where request_id = new.id;
  end if;
  return new;
end;
$$;
drop trigger if exists clear_delivery_tracking_after_completion on public.delivery_requests;
create trigger clear_delivery_tracking_after_completion after update of status on public.delivery_requests
  for each row execute function public.clear_delivery_tracking_after_completion();

do $$
begin
  alter publication supabase_realtime add table public.delivery_tracking;
exception when duplicate_object then null;
end $$;
