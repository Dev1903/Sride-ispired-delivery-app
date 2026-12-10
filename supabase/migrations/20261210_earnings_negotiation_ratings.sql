-- Apply once to add delivery fee counteroffers, completed earnings, and requester ratings.
alter table public.delivery_requests add column if not exists proposed_reward_inr integer;
alter table public.delivery_requests add column if not exists reward_proposed_by uuid references auth.users(id) on delete set null;
alter table public.delivery_requests add column if not exists delivered_at timestamptz;

alter table public.delivery_requests drop constraint if exists delivery_requests_status_check;
alter table public.delivery_requests add constraint delivery_requests_status_check
  check (status in ('open', 'deadline_proposed', 'price_proposed', 'accepted', 'picked_up', 'in_transit', 'delivered'));

create or replace function public.enforce_delivery_status_transition()
returns trigger language plpgsql set search_path = public
as $$
begin
  if old.status is distinct from new.status
    or old.proposed_reward_inr is distinct from new.proposed_reward_inr
    or old.reward_proposed_by is distinct from new.reward_proposed_by then
    if old.status = 'open' then
      if new.status not in ('accepted', 'deadline_proposed', 'price_proposed')
        or new.traveller_id <> auth.uid() or old.requester_id = auth.uid() then
        raise exception 'This delivery cannot be accepted by this account.';
      end if;
      if new.status = 'deadline_proposed' and new.proposed_deadline_at <= old.deadline_at then
        raise exception 'A proposed deadline must be later than the requested deadline.';
      end if;
      if new.status = 'price_proposed' and (new.reward_proposed_by <> auth.uid()
        or new.proposed_reward_inr is null or new.proposed_reward_inr < 1) then
        raise exception 'A valid delivery fee proposal is required.';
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
    elsif old.status = 'price_proposed' then
      if new.status = 'price_proposed' then
        if auth.uid() = old.reward_proposed_by
          or auth.uid() not in (old.requester_id, old.traveller_id)
          or new.reward_proposed_by <> auth.uid()
          or new.proposed_reward_inr is null or new.proposed_reward_inr < 1 then
          raise exception 'The other participant may make one counteroffer.';
        end if;
      elsif new.status = 'accepted' then
        if auth.uid() = old.reward_proposed_by
          or new.reward_inr <> old.proposed_reward_inr
          or new.traveller_id <> old.traveller_id then
          raise exception 'Only the other participant can accept the proposed fee.';
        end if;
      elsif new.status = 'open' then
        if auth.uid() = old.reward_proposed_by or new.traveller_id is not null then
          raise exception 'Only the other participant can decline the proposed fee.';
        end if;
      else
        raise exception 'Respond to the open fee proposal before continuing.';
      end if;
    elsif old.traveller_id <> auth.uid()
      or not ((old.status = 'accepted' and new.status = 'picked_up')
        or (old.status = 'picked_up' and new.status = 'in_transit')
        or (old.status = 'in_transit' and new.status = 'delivered')) then
      raise exception 'Delivery status must advance through the expected steps.';
    end if;
  end if;
  if new.status = 'delivered' and old.status is distinct from 'delivered' then
    new.delivered_at := coalesce(new.delivered_at, now());
  end if;
  return new;
end;
$$;

drop policy if exists "travellers accept or update deliveries" on public.delivery_requests;
create policy "participants accept or update deliveries" on public.delivery_requests
  for update to authenticated
  using ((status = 'open' and requester_id <> (select auth.uid()))
    or requester_id = (select auth.uid()) or traveller_id = (select auth.uid()))
  with check (requester_id = (select auth.uid()) or traveller_id = (select auth.uid()));

create or replace function public.propose_delivery_reward(p_request_id uuid, p_reward_inr integer)
returns void language plpgsql security definer set search_path = public
as $$
declare request_row public.delivery_requests%rowtype; traveller_label text;
begin
  if p_reward_inr is null or p_reward_inr < 1 or p_reward_inr > 100000 then
    raise exception 'Enter a delivery fee between ₹1 and ₹100,000.';
  end if;
  select * into request_row from public.delivery_requests where id = p_request_id for update;
  if request_row.id is null then raise exception 'Delivery request not found.'; end if;

  if request_row.status = 'open' and request_row.requester_id <> auth.uid() then
    select coalesce(raw_user_meta_data->>'display_name', split_part(email, '@', 1), 'Traveller')
      into traveller_label from auth.users where id = auth.uid();
    update public.delivery_requests set status = 'price_proposed',
      traveller_id = auth.uid(), traveller_name = traveller_label,
      proposed_reward_inr = p_reward_inr, reward_proposed_by = auth.uid(), updated_at = now()
    where id = p_request_id;
  elsif request_row.status = 'price_proposed'
    and auth.uid() in (request_row.requester_id, request_row.traveller_id)
    and request_row.reward_proposed_by <> auth.uid() then
    update public.delivery_requests set proposed_reward_inr = p_reward_inr,
      reward_proposed_by = auth.uid(), updated_at = now()
    where id = p_request_id;
  else
    raise exception 'This request is not available for a fee offer or counteroffer.';
  end if;
end;
$$;

create or replace function public.respond_to_delivery_reward(p_request_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public
as $$
declare request_row public.delivery_requests%rowtype;
begin
  select * into request_row from public.delivery_requests where id = p_request_id for update;
  if request_row.id is null or request_row.status <> 'price_proposed'
    or auth.uid() = request_row.reward_proposed_by then
    raise exception 'There is no fee proposal waiting for this account.';
  end if;
  if p_accept then
    update public.delivery_requests set status = 'accepted',
      reward_inr = request_row.proposed_reward_inr, proposed_reward_inr = null,
      reward_proposed_by = null, accepted_at = now(), updated_at = now()
    where id = p_request_id;
  else
    update public.delivery_requests set status = 'open', traveller_id = null,
      traveller_name = null, proposed_reward_inr = null, reward_proposed_by = null, updated_at = now()
    where id = p_request_id;
  end if;
end;
$$;

create table if not exists public.delivery_ratings (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.delivery_requests(id) on delete cascade,
  rater_id uuid not null references auth.users(id) on delete cascade,
  ratee_id uuid not null references auth.users(id) on delete cascade,
  stars integer not null check (stars between 1 and 5),
  review text check (char_length(review) <= 500),
  created_at timestamptz not null default now(),
  unique (request_id, rater_id)
);
alter table public.delivery_ratings enable row level security;
drop policy if exists "Participants read delivery ratings" on public.delivery_ratings;
create policy "Participants read delivery ratings" on public.delivery_ratings
  for select to authenticated using (
    rater_id = (select auth.uid()) or ratee_id = (select auth.uid())
    or exists (select 1 from public.delivery_requests r where r.id = request_id
      and (r.requester_id = (select auth.uid()) or r.traveller_id = (select auth.uid())))
  );
grant select on public.delivery_ratings to authenticated;

create or replace function public.get_traveller_rating_summaries(p_traveller_ids uuid[])
returns table(user_id uuid, average_rating numeric, rating_count bigint)
language sql stable security definer set search_path = public
as $$
  select requested.user_id, round(avg(rating.stars)::numeric, 1), count(rating.id)
  from unnest(coalesce(p_traveller_ids, '{}'::uuid[])) as requested(user_id)
  left join public.delivery_ratings rating on rating.ratee_id = requested.user_id
  group by requested.user_id;
$$;
revoke all on function public.get_traveller_rating_summaries(uuid[]) from public, anon;
grant execute on function public.get_traveller_rating_summaries(uuid[]) to authenticated;

create or replace function public.rate_delivery(p_request_id uuid, p_stars integer, p_review text default null)
returns void language plpgsql security definer set search_path = public
as $$
declare request_row public.delivery_requests%rowtype;
begin
  if p_stars not between 1 and 5 then raise exception 'Choose a rating from 1 to 5 stars.'; end if;
  select * into request_row from public.delivery_requests where id = p_request_id;
  if request_row.id is null or request_row.status <> 'delivered'
    or request_row.requester_id <> auth.uid() or request_row.traveller_id is null then
    raise exception 'Only the requester can rate a completed delivery.';
  end if;
  insert into public.delivery_ratings(request_id, rater_id, ratee_id, stars, review)
  values (p_request_id, auth.uid(), request_row.traveller_id, p_stars, left(nullif(trim(p_review), ''), 500))
  on conflict (request_id, rater_id) do update set stars = excluded.stars, review = excluded.review;
end;
$$;

revoke all on function public.propose_delivery_reward(uuid, integer) from public, anon;
revoke all on function public.respond_to_delivery_reward(uuid, boolean) from public, anon;
revoke all on function public.rate_delivery(uuid, integer, text) from public, anon;
grant execute on function public.propose_delivery_reward(uuid, integer) to authenticated;
grant execute on function public.respond_to_delivery_reward(uuid, boolean) to authenticated;
grant execute on function public.rate_delivery(uuid, integer, text) to authenticated;

revoke update (reward_inr, proposed_reward_inr, reward_proposed_by, proposed_deadline_at,
  deadline_at, delivered_at) on public.delivery_requests from authenticated;

create or replace function public.notify_delivery_fee_offer()
returns trigger language plpgsql security definer set search_path = public
as $$
declare target_user uuid; notification_kind text; notification_title text; notification_body text;
begin
  if new.status <> 'price_proposed'
    or (old.proposed_reward_inr is not distinct from new.proposed_reward_inr
      and old.reward_proposed_by is not distinct from new.reward_proposed_by) then
    return new;
  end if;
  if new.reward_proposed_by = new.requester_id then
    target_user := new.traveller_id;
    notification_kind := 'delivery_fee_countered';
    notification_title := 'The requester countered your delivery fee';
    notification_body := 'A new ₹' || new.proposed_reward_inr || ' fee offer is waiting for “' || new.item || '”.';
  else
    target_user := new.requester_id;
    notification_kind := 'delivery_fee_proposed';
    notification_title := 'A traveller proposed a delivery fee';
    notification_body := coalesce(new.traveller_name, 'A traveller') || ' offered ₹' || new.proposed_reward_inr || ' for “' || new.item || '”.';
  end if;
  if target_user is not null then
    insert into public.notifications(user_id, delivery_request_id, kind, title, body)
    values (target_user, new.id, notification_kind, notification_title, notification_body);
  end if;
  return new;
end;
$$;
drop trigger if exists delivery_fee_offer_notification on public.delivery_requests;
create trigger delivery_fee_offer_notification after update of proposed_reward_inr, reward_proposed_by
  on public.delivery_requests for each row execute function public.notify_delivery_fee_offer();

do $$
begin
  alter publication supabase_realtime add table public.delivery_ratings;
exception when duplicate_object then null;
end $$;

