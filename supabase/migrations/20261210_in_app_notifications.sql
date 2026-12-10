-- Apply in Supabase SQL Editor to enable persistent, realtime notifications.
create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  delivery_request_id uuid references public.delivery_requests(id) on delete set null,
  kind text not null,
  title text not null,
  body text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists notifications_user_unread_idx
  on public.notifications(user_id, created_at desc) where read_at is null;
create index if not exists notifications_user_created_idx
  on public.notifications(user_id, created_at desc);

alter table public.notifications enable row level security;
drop policy if exists "Users read their own notifications" on public.notifications;
create policy "Users read their own notifications" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "Users mark their own notifications read" on public.notifications;
create policy "Users mark their own notifications read" on public.notifications
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create or replace function public.notify_delivery_update()
returns trigger language plpgsql security definer set search_path = public
as $$
declare target_user uuid; notification_kind text; notification_title text; notification_body text;
begin
  if tg_op <> 'UPDATE' or old.status is not distinct from new.status then
    return new;
  end if;

  if old.status = 'open' and new.status = 'accepted' then
    target_user := old.requester_id;
    notification_kind := 'delivery_accepted';
    notification_title := 'A traveller accepted your request';
    notification_body := coalesce(new.traveller_name, 'A traveller') || ' accepted “' || new.item || '”.';
  elsif old.status = 'open' and new.status = 'deadline_proposed' then
    target_user := old.requester_id;
    notification_kind := 'deadline_proposed';
    notification_title := 'A traveller proposed a new deadline';
    notification_body := coalesce(new.traveller_name, 'A traveller') || ' can deliver “' || new.item || '” later. Review the proposal in Deliveries.';
  elsif old.status = 'deadline_proposed' and new.status = 'accepted' then
    target_user := new.traveller_id;
    notification_kind := 'deadline_accepted';
    notification_title := 'Your deadline proposal was accepted';
    notification_body := 'The requester accepted the updated deadline for “' || new.item || '”. You are assigned to this delivery.';
  elsif old.status = 'deadline_proposed' and new.status = 'open' then
    target_user := old.traveller_id;
    notification_kind := 'deadline_declined';
    notification_title := 'Your deadline proposal was declined';
    notification_body := 'The requester declined the updated deadline for “' || old.item || '”. The request is open again.';
  elsif new.status = 'picked_up' then
    target_user := new.requester_id;
    notification_kind := 'delivery_picked_up';
    notification_title := 'Your item was picked up';
    notification_body := 'The traveller picked up “' || new.item || '”.';
  elsif new.status = 'in_transit' then
    target_user := new.requester_id;
    notification_kind := 'delivery_in_transit';
    notification_title := 'Your item is on the way';
    notification_body := '“' || new.item || '” is now in transit.';
  elsif new.status = 'delivered' then
    target_user := new.requester_id;
    notification_kind := 'delivery_delivered';
    notification_title := 'Your item was delivered';
    notification_body := '“' || new.item || '” has been marked delivered and moved to History.';
  end if;

  if target_user is not null then
    insert into public.notifications(user_id, delivery_request_id, kind, title, body)
    values (target_user, new.id, notification_kind, notification_title, notification_body);
  end if;
  return new;
end;
$$;

drop trigger if exists delivery_update_notification on public.delivery_requests;
create trigger delivery_update_notification
  after update on public.delivery_requests
  for each row execute function public.notify_delivery_update();

do $$
begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null;
end $$;
