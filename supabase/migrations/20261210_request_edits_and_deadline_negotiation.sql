-- Apply this once to an existing Wayfarer Supabase project.
alter table public.delivery_requests add column if not exists proposed_deadline_at timestamptz;
alter table public.delivery_requests drop constraint if exists delivery_requests_status_check;
alter table public.delivery_requests add constraint delivery_requests_status_check
  check (status in ('open', 'deadline_proposed', 'accepted', 'picked_up', 'in_transit', 'delivered'));

create or replace function public.enforce_delivery_status_transition()
returns trigger language plpgsql
set search_path = public
as $$
begin
  if old.status is distinct from new.status then
    if old.status = 'open' then
      if new.status not in ('accepted', 'deadline_proposed')
        or new.traveller_id <> auth.uid() or old.requester_id = auth.uid() then
        raise exception 'This delivery cannot be accepted by this account.';
      end if;
      if new.status = 'deadline_proposed' and new.proposed_deadline_at <= old.deadline_at then
        raise exception 'A proposed deadline must be later than the requested deadline.';
      end if;
    elsif old.status = 'deadline_proposed' then
      if auth.uid() <> old.requester_id or new.status not in ('accepted', 'open') then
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
