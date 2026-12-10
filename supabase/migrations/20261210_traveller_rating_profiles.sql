-- Apply after the earnings/ratings migration to expose aggregate traveller ratings.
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
