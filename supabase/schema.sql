-- Run this in Supabase SQL Editor. PostGIS narrows candidates to points near
-- the traveller's real Mapbox road geometry; the app then measures detours.
create extension if not exists postgis with schema extensions;

create table if not exists public.journeys (
  user_id uuid primary key references auth.users(id) on delete cascade,
  from_label text not null,
  to_label text not null,
  departure_date date not null,
  departure_time time not null,
  departure_at timestamptz not null,
  max_detour_km numeric not null default 15 check (max_detour_km between 0 and 100),
  max_carry_kg numeric not null default 5 check (max_carry_kg > 0),
  start_lat double precision not null,
  start_lng double precision not null,
  end_lat double precision not null,
  end_lng double precision not null,
  route_geometry jsonb not null,
  route_distance_m numeric not null,
  route_duration_s numeric not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.delivery_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  requester_name text not null,
  traveller_id uuid references auth.users(id) on delete set null,
  traveller_name text,
  item text not null,
  item_type text not null,
  pickup_area text not null,
  delivery_area text not null,
  reward_inr integer not null check (reward_inr > 0),
  weight_label text not null default '0.5 kg',
  weight_kg numeric not null default 0.5 check (weight_kg > 0),
  deadline_at timestamptz not null,
  status text not null default 'open' check (status in ('open', 'accepted', 'picked_up', 'in_transit', 'delivered')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  proposed_deadline_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.delivery_requests add column if not exists proposed_deadline_at timestamptz;
alter table public.delivery_requests drop constraint if exists delivery_requests_status_check;
alter table public.delivery_requests add constraint delivery_requests_status_check
  check (status in ('open', 'deadline_proposed', 'accepted', 'picked_up', 'in_transit', 'delivered'));

create table if not exists public.delivery_locations (
  request_id uuid primary key references public.delivery_requests(id) on delete cascade,
  requester_id uuid not null references auth.users(id) on delete cascade,
  pickup_address text not null,
  delivery_address text not null,
  pickup_lat double precision not null,
  pickup_lng double precision not null,
  delivery_lat double precision not null,
  delivery_lng double precision not null
);

create index if not exists delivery_requests_status_deadline_idx
  on public.delivery_requests(status, deadline_at);
create index if not exists delivery_locations_pickup_geog_idx on public.delivery_locations
  using gist ((extensions.st_setsrid(extensions.st_makepoint(pickup_lng, pickup_lat), 4326)::extensions.geography));
create index if not exists delivery_locations_dropoff_geog_idx on public.delivery_locations
  using gist ((extensions.st_setsrid(extensions.st_makepoint(delivery_lng, delivery_lat), 4326)::extensions.geography));

alter table public.journeys enable row level security;
alter table public.delivery_requests enable row level security;
alter table public.delivery_locations enable row level security;

drop policy if exists "travellers manage own journey" on public.journeys;
create policy "travellers manage own journey" on public.journeys
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "users read own and accepted requests" on public.delivery_requests;
create policy "users read available and own requests" on public.delivery_requests
  for select to authenticated
  using (status = 'open' or requester_id = (select auth.uid()) or traveller_id = (select auth.uid()));

drop policy if exists "requesters create own requests" on public.delivery_requests;
create policy "requesters create own requests" on public.delivery_requests
  for insert to authenticated
  with check (requester_id = (select auth.uid()) and status = 'open');

drop policy if exists "travellers accept or update deliveries" on public.delivery_requests;
create policy "travellers accept or update deliveries" on public.delivery_requests
  for update to authenticated
  using (
    (status = 'open' and requester_id <> (select auth.uid()))
    or traveller_id = (select auth.uid())
  )
  with check (
    traveller_id = (select auth.uid())
    and status in ('accepted', 'picked_up', 'in_transit', 'delivered')
  );

create or replace function public.enforce_delivery_status_transition()
returns trigger language plpgsql
set search_path = public
as $$
begin
  if old.status is distinct from new.status then
    if old.status = 'open' then
      if new.status not in ('accepted', 'deadline_proposed') or new.traveller_id <> auth.uid() or old.requester_id = auth.uid() then
        raise exception 'This delivery cannot be accepted by this account.';
      end if;
      if new.status = 'deadline_proposed' and new.proposed_deadline_at <= old.deadline_at then
        raise exception 'A proposed deadline must be later than the requested deadline.';
      end if;
    elsif old.status = 'deadline_proposed' then
      if auth.uid() <> old.requester_id
        or not (new.status = 'accepted' or new.status = 'open') then
        raise exception 'Only the requester can accept or decline a deadline proposal.';
      end if;
      if new.status = 'accepted' and (new.traveller_id <> old.traveller_id
        or new.deadline_at <> old.proposed_deadline_at) then
        raise exception 'The accepted delivery must use the proposed deadline and traveller.';
      end if;
      if new.status = 'open' and new.traveller_id is not null then
        raise exception 'Declining a proposal must release the request.';
      end if;
    elsif old.traveller_id <> auth.uid()
      or not ((old.status = 'accepted' and new.status = 'picked_up')
        or (old.status = 'picked_up' and new.status = 'in_transit')
        or (old.status = 'in_transit' and new.status = 'delivered')) then
      raise exception 'Delivery status must advance through the expected steps.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists delivery_status_transition on public.delivery_requests;
create trigger delivery_status_transition
  before update on public.delivery_requests
  for each row execute function public.enforce_delivery_status_transition();

grant select, insert on public.delivery_requests to authenticated;
grant update (status, traveller_id, traveller_name, accepted_at, updated_at)
  on public.delivery_requests to authenticated;
grant delete on public.delivery_requests to authenticated;
grant select, insert, update, delete on public.journeys to authenticated;
grant select, insert on public.delivery_locations to authenticated;

drop policy if exists "requesters add private locations" on public.delivery_locations;
create policy "requesters add private locations" on public.delivery_locations
  for insert to authenticated
  with check (requester_id = (select auth.uid()) and exists (
    select 1 from public.delivery_requests r where r.id = request_id and r.requester_id = (select auth.uid())
  ));
drop policy if exists "participants read private locations" on public.delivery_locations;
create policy "participants read private locations" on public.delivery_locations
  for select to authenticated
  using (exists (
    select 1 from public.delivery_requests r where r.id = request_id
      and (r.requester_id = (select auth.uid()) or r.traveller_id = (select auth.uid()))
  ));
drop policy if exists "requesters remove incomplete requests" on public.delivery_requests;
create policy "requesters remove incomplete requests" on public.delivery_requests
  for delete to authenticated
  using (requester_id = (select auth.uid()) and status = 'open');

create or replace function public.create_delivery_request(
  p_item text, p_item_type text, p_requester_name text,
  p_pickup_address text, p_delivery_address text,
  p_pickup_area text, p_delivery_area text,
  p_pickup_lat double precision, p_pickup_lng double precision,
  p_delivery_lat double precision, p_delivery_lng double precision,
  p_reward_inr integer, p_weight_label text, p_weight_kg numeric,
  p_deadline_at timestamptz
)
returns uuid
language plpgsql security invoker
set search_path = public
as $$
declare new_request_id uuid;
begin
  insert into public.delivery_requests (
    requester_id, requester_name, item, item_type, pickup_area, delivery_area,
    reward_inr, weight_label, weight_kg, deadline_at, status
  ) values (
    auth.uid(), p_requester_name, p_item, p_item_type, p_pickup_area, p_delivery_area,
    p_reward_inr, p_weight_label, p_weight_kg, p_deadline_at, 'open'
  ) returning id into new_request_id;

  insert into public.delivery_locations (
    request_id, requester_id, pickup_address, delivery_address,
    pickup_lat, pickup_lng, delivery_lat, delivery_lng
  ) values (new_request_id, auth.uid(), p_pickup_address, p_delivery_address,
    p_pickup_lat, p_pickup_lng, p_delivery_lat, p_delivery_lng);

  return new_request_id;
end;
$$;

revoke all on function public.create_delivery_request(
  text, text, text, text, text, text, text,
  double precision, double precision, double precision, double precision,
  integer, text, numeric, timestamptz
) from public, anon;
grant execute on function public.create_delivery_request(
  text, text, text, text, text, text, text,
  double precision, double precision, double precision, double precision,
  integer, text, numeric, timestamptz
) to authenticated;

create or replace function public.match_delivery_requests(
  p_route_geojson jsonb,
  p_corridor_meters integer default 8000
)
returns table (
  id uuid, item text, item_type text, pickup_area text, delivery_area text,
  pickup_lat double precision, pickup_lng double precision,
  delivery_lat double precision, delivery_lng double precision,
  reward_inr integer, weight_label text, weight_kg numeric, deadline_at timestamptz,
  requester_name text, status text
)
language sql stable security definer
set search_path = public, extensions
as $$
  with route as (
    select extensions.st_geomfromgeojson(p_route_geojson::text)::extensions.geography as line
  )
  select r.id, r.item, r.item_type, r.pickup_area, r.delivery_area,
         l.pickup_lat, l.pickup_lng, l.delivery_lat, l.delivery_lng,
         r.reward_inr, r.weight_label, r.weight_kg, r.deadline_at, r.requester_name, r.status
  from public.delivery_requests r
  join public.delivery_locations l on l.request_id = r.id, route
  where auth.uid() is not null
    and r.status = 'open'
    and r.requester_id <> auth.uid()
    and extensions.st_dwithin(route.line,
      extensions.st_setsrid(extensions.st_makepoint(l.pickup_lng, l.pickup_lat), 4326)::extensions.geography,
      greatest(1000, least(p_corridor_meters, 50000)))
    and extensions.st_dwithin(route.line,
      extensions.st_setsrid(extensions.st_makepoint(l.delivery_lng, l.delivery_lat), 4326)::extensions.geography,
      greatest(1000, least(p_corridor_meters, 50000)));
$$;

revoke all on function public.match_delivery_requests(jsonb, integer) from public, anon;
grant execute on function public.match_delivery_requests(jsonb, integer) to authenticated;

-- Requesters may edit open requests. A traveller can reserve an otherwise
-- compatible request by proposing a later deadline; the requester then decides.
create or replace function public.update_delivery_request(
  p_request_id uuid, p_item text, p_item_type text,
  p_pickup_address text, p_delivery_address text,
  p_pickup_area text, p_delivery_area text,
  p_pickup_lat double precision, p_pickup_lng double precision,
  p_delivery_lat double precision, p_delivery_lng double precision,
  p_reward_inr integer, p_weight_label text, p_weight_kg numeric,
  p_deadline_at timestamptz
)
returns void language plpgsql security definer set search_path = public
as $$
declare current_requester uuid; current_status text;
begin
  select requester_id, status into current_requester, current_status
  from public.delivery_requests where id = p_request_id for update;
  if current_requester is distinct from auth.uid() or current_status <> 'open' then
    raise exception 'Only the requester can edit an open delivery request.';
  end if;
  update public.delivery_requests set
    item = p_item, item_type = p_item_type, pickup_area = p_pickup_area,
    delivery_area = p_delivery_area, reward_inr = p_reward_inr,
    weight_label = p_weight_label, weight_kg = p_weight_kg,
    deadline_at = p_deadline_at, updated_at = now()
  where id = p_request_id;
  update public.delivery_locations set
    pickup_address = p_pickup_address, delivery_address = p_delivery_address,
    pickup_lat = p_pickup_lat, pickup_lng = p_pickup_lng,
    delivery_lat = p_delivery_lat, delivery_lng = p_delivery_lng
  where request_id = p_request_id and requester_id = auth.uid();
end;
$$;
revoke all on function public.update_delivery_request(
  uuid, text, text, text, text, text, text,
  double precision, double precision, double precision, double precision,
  integer, text, numeric, timestamptz
) from public, anon;
grant execute on function public.update_delivery_request(
  uuid, text, text, text, text, text, text,
  double precision, double precision, double precision, double precision,
  integer, text, numeric, timestamptz
) to authenticated;

create or replace function public.propose_delivery_deadline(p_request_id uuid, p_proposed_deadline_at timestamptz)
returns void language plpgsql security definer set search_path = public
as $$
declare request_row public.delivery_requests%rowtype; traveller_label text;
begin
  select * into request_row from public.delivery_requests where id = p_request_id for update;
  if request_row.id is null or request_row.status <> 'open' or request_row.requester_id = auth.uid() then
    raise exception 'This request is no longer available for a deadline proposal.';
  end if;
  if p_proposed_deadline_at <= request_row.deadline_at then
    raise exception 'Choose a deadline later than the requester’s current deadline.';
  end if;
  select coalesce(raw_user_meta_data->>'display_name', split_part(email, '@', 1), 'Traveller')
    into traveller_label from auth.users where id = auth.uid();
  update public.delivery_requests set status = 'deadline_proposed',
    traveller_id = auth.uid(), traveller_name = traveller_label,
    proposed_deadline_at = p_proposed_deadline_at, updated_at = now()
  where id = p_request_id;
end;
$$;
revoke all on function public.propose_delivery_deadline(uuid, timestamptz) from public, anon;
grant execute on function public.propose_delivery_deadline(uuid, timestamptz) to authenticated;

create or replace function public.respond_to_deadline_proposal(p_request_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public
as $$
declare request_row public.delivery_requests%rowtype;
begin
  select * into request_row from public.delivery_requests where id = p_request_id for update;
  if request_row.id is null or request_row.status <> 'deadline_proposed'
    or request_row.requester_id <> auth.uid() then
    raise exception 'There is no pending deadline proposal for this account.';
  end if;
  if p_accept then
    update public.delivery_requests set status = 'accepted',
      deadline_at = request_row.proposed_deadline_at,
      proposed_deadline_at = null, accepted_at = now(), updated_at = now()
    where id = p_request_id;
  else
    update public.delivery_requests set status = 'open', traveller_id = null,
      traveller_name = null, proposed_deadline_at = null, updated_at = now()
    where id = p_request_id;
  end if;
end;
$$;
revoke all on function public.respond_to_deadline_proposal(uuid, boolean) from public, anon;
grant execute on function public.respond_to_deadline_proposal(uuid, boolean) to authenticated;

-- Enable Postgres Changes in Supabase Realtime for live delivery status.
do $$
begin
  alter publication supabase_realtime add table public.delivery_requests;
  alter publication supabase_realtime add table public.journeys;
exception when duplicate_object then null;
end $$;
