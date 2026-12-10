const table = 'delivery_requests'
const notificationsTable = 'notifications'

export function watchNotifications(client, userId, onChange, onError) {
  let closed = false
  const load = async () => {
    const { data, error } = await client.from(notificationsTable).select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(40)
    if (closed) return
    if (error) onError(error)
    else onChange(data || [])
  }
  load()
  const channel = client.channel(`notifications-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: notificationsTable, filter: `user_id=eq.${userId}` }, load)
    .subscribe((status, error) => { if (status === 'CHANNEL_ERROR' && error) onError(error) })
  return () => { closed = true; client.removeChannel(channel) }
}

export async function markNotificationRead(client, notificationId, userId) {
  const { error } = await client.from(notificationsTable).update({ read_at: new Date().toISOString() })
    .eq('id', notificationId).eq('user_id', userId).is('read_at', null)
  if (error) throw error
}

export async function markAllNotificationsRead(client, userId) {
  const { error } = await client.from(notificationsTable).update({ read_at: new Date().toISOString() })
    .eq('user_id', userId).is('read_at', null)
  if (error) throw error
}

function statusLabel(status) {
  return ({ picked_up: 'Picked up', in_transit: 'In transit', deadline_proposed: 'Deadline proposed', price_proposed: 'Price proposed' })[status]
    || status.charAt(0).toUpperCase() + status.slice(1)
}

const legacyItemIcons = { '◇': 'box', '◎': 'camera', '✳': 'gift', '▤': 'book' }

function mapMatch(row) {
  const name = row.requester_name || 'Wayfarer member'
  return {
    ...row,
    id: row.id,
    type: row.item_type,
    from: row.pickup_area,
    to: row.delivery_area,
    pickup: row.pickup_area,
    drop: row.delivery_area,
    pickupCoordinates: [row.pickup_lng, row.pickup_lat],
    deliveryCoordinates: [row.delivery_lng, row.delivery_lat],
    reward: Number(row.reward_inr),
    weight: row.weight_label,
    weightKg: Number(row.weight_kg || 0.5),
    deadline: row.deadline_at,
    name,
    initials: name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase(),
    color: row.color || 'lavender',
    icon: legacyItemIcons[row.icon] || row.icon || 'box',
    status: statusLabel(row.status),
  }
}

export function watchRouteMatches(client, userId, geometry, onChange, onError) {
  let closed = false
  const load = async () => {
    const { data, error } = await client.rpc('match_delivery_requests', {
      p_route_geojson: geometry,
      p_corridor_meters: 8000,
    })
    if (closed) return
    if (error) onError(error)
    else onChange((data || []).map(mapMatch))
  }
  load()
  const channel = client.channel(`route-matches-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table }, load)
    .subscribe((status, error) => { if (status === 'CHANNEL_ERROR' && error) onError(error) })
  return () => { closed = true; client.removeChannel(channel) }
}

export function watchMyDeliveries(client, userId, onChange, onError) {
  let closed = false
  const load = async () => {
    const { data, error } = await client.from(table).select('*')
      .or(`requester_id.eq.${userId},traveller_id.eq.${userId}`)
      .order('created_at', { ascending: false })
    if (closed) return
    if (error) onError(error)
    else {
      const rows = data || []
      const { data: locations, error: locationError } = rows.length
        ? await client.from('delivery_locations').select('*').in('request_id', rows.map((row) => row.id))
        : { data: [], error: null }
      if (closed) return
      if (locationError) onError(locationError)
      else {
        const privateLocations = new Map((locations || []).map((location) => [location.request_id, location]))
        const travellerIds = [...new Set(rows.map((row) => row.traveller_id).filter(Boolean))]
        const { data: travellerRatings, error: profileError } = travellerIds.length
          ? await client.rpc('get_traveller_rating_summaries', { p_traveller_ids: travellerIds })
          : { data: [], error: null }
        if (closed) return
        if (profileError) onError(profileError)
        else {
        const profileByTraveller = new Map((travellerRatings || []).map((profile) => [profile.user_id, {
          average: profile.average_rating == null ? null : Number(profile.average_rating),
          count: Number(profile.rating_count || 0),
        }]))
        const { data: ratings, error: ratingsError } = rows.length
          ? await client.from('delivery_ratings').select('request_id,rater_id,ratee_id,stars,review').in('request_id', rows.map((row) => row.id))
          : { data: [], error: null }
        if (closed) return
        if (ratingsError) onError(ratingsError)
        else {
          const ratingByRequest = new Map((ratings || []).map((rating) => [rating.request_id, rating]))
          onChange(rows.map((row) => {
            const rating = ratingByRequest.get(row.id)
            const location = privateLocations.get(row.id)
            return {
              ...mapMatch(row),
              from: location?.pickup_address || row.pickup_area,
              to: location?.delivery_address || row.delivery_area,
              pickupCoordinates: location ? [location.pickup_lng, location.pickup_lat] : null,
              deliveryCoordinates: location ? [location.delivery_lng, location.delivery_lat] : null,
              name: row.requester_name || 'Wayfarer member',
              travellerName: row.traveller_name || 'Traveller',
              travellerProfile: profileByTraveller.get(row.traveller_id) || { average: null, count: 0 },
              isRequester: row.requester_id === userId,
              proposedDeadlineAt: row.proposed_deadline_at,
              proposedReward: row.proposed_reward_inr == null ? null : Number(row.proposed_reward_inr),
              rewardProposedBy: row.reward_proposed_by,
              myRating: rating?.rater_id === userId ? rating : null,
              deliveryRating: rating || null,
            }
          }))
        }
        }
      }
    }
  }
  load()
  const channel = client.channel(`my-deliveries-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table }, load)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'delivery_ratings' }, load)
    .subscribe((status, error) => { if (status === 'CHANNEL_ERROR' && error) onError(error) })
  return () => { closed = true; client.removeChannel(channel) }
}

export function watchJourney(client, userId, onChange, onError) {
  let closed = false
  const load = async () => {
    const { data, error } = await client.from('journeys').select('*').eq('user_id', userId).maybeSingle()
    if (closed) return
    if (error) onError(error)
    else if (data) onChange({
      from: data.from_label,
      to: data.to_label,
      date: new Date(`${data.departure_date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }),
      time: new Date(`1970-01-01T${data.departure_time}`).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }),
      departureDate: data.departure_date,
      departureTime: data.departure_time.slice(0, 5),
      departureAt: data.departure_at,
      maxDetourKm: data.max_detour_km,
      maxCarryKg: Number(data.max_carry_kg || 5),
      startCoordinates: [data.start_lng, data.start_lat],
      destinationCoordinates: [data.end_lng, data.end_lat],
      geometry: data.route_geometry,
      distanceKm: Number(data.route_distance_m || 0) / 1000,
      durationMinutes: Number(data.route_duration_s || 0) / 60,
    })
    else onChange(null)
  }
  load()
  const channel = client.channel(`journey-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'journeys', filter: `user_id=eq.${userId}` }, load)
    .subscribe((status, error) => { if (status === 'CHANNEL_ERROR' && error) onError(error) })
  return () => { closed = true; client.removeChannel(channel) }
}

export async function saveJourney(client, userId, journey) {
  const { error } = await client.from('journeys').upsert({
    user_id: userId,
    from_label: journey.from,
    to_label: journey.to,
    departure_date: journey.departureDate,
    departure_time: journey.departureTime,
    departure_at: journey.departureAt,
    max_detour_km: journey.maxDetourKm,
    max_carry_kg: journey.maxCarryKg,
    start_lat: journey.startCoordinates[1],
    start_lng: journey.startCoordinates[0],
    end_lat: journey.destinationCoordinates[1],
    end_lng: journey.destinationCoordinates[0],
    route_geometry: journey.geometry,
    route_distance_m: journey.distanceKm * 1000,
    route_duration_s: journey.durationMinutes * 60,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
}

export async function deleteJourney(client, userId) {
  const { error } = await client.from('journeys').delete().eq('user_id', userId)
  if (error) throw error
}

export async function createDeliveryRequest(client, user, request) {
  const { error } = await client.rpc('create_delivery_request', {
    p_item: request.item,
    p_item_type: request.type,
    p_requester_name: user.user_metadata?.display_name || user.email?.split('@')[0] || 'Requester',
    p_pickup_address: request.from,
    p_delivery_address: request.to,
    p_pickup_area: request.pickupArea,
    p_delivery_area: request.deliveryArea,
    p_pickup_lat: request.pickupCoordinates[1],
    p_pickup_lng: request.pickupCoordinates[0],
    p_delivery_lat: request.deliveryCoordinates[1],
    p_delivery_lng: request.deliveryCoordinates[0],
    p_reward_inr: request.reward,
    p_weight_label: request.weight,
    p_weight_kg: request.weightKg,
    p_deadline_at: request.deadline,
  })
  if (error) throw error
}

export async function editDeliveryRequest(client, requestId, request) {
  const { error } = await client.rpc('update_delivery_request', {
    p_request_id: requestId,
    p_item: request.item,
    p_item_type: request.type,
    p_pickup_address: request.from,
    p_delivery_address: request.to,
    p_pickup_area: request.pickupArea,
    p_delivery_area: request.deliveryArea,
    p_pickup_lat: request.pickupCoordinates[1],
    p_pickup_lng: request.pickupCoordinates[0],
    p_delivery_lat: request.deliveryCoordinates[1],
    p_delivery_lng: request.deliveryCoordinates[0],
    p_reward_inr: request.reward,
    p_weight_label: request.weight,
    p_weight_kg: request.weightKg,
    p_deadline_at: request.deadline,
  })
  if (error) throw error
}

export async function proposeDeliveryDeadline(client, requestId, proposedDeadlineAt) {
  const { error } = await client.rpc('propose_delivery_deadline', {
    p_request_id: requestId,
    p_proposed_deadline_at: proposedDeadlineAt,
  })
  if (error) throw error
}

export async function respondToDeadlineProposal(client, requestId, accept) {
  const { error } = await client.rpc('respond_to_deadline_proposal', {
    p_request_id: requestId,
    p_accept: accept,
  })
  if (error) throw error
}

export async function proposeDeliveryReward(client, requestId, rewardInr) {
  const { error } = await client.rpc('propose_delivery_reward', {
    p_request_id: requestId,
    p_reward_inr: rewardInr,
  })
  if (error) throw error
}

export async function respondToDeliveryReward(client, requestId, accept) {
  const { error } = await client.rpc('respond_to_delivery_reward', {
    p_request_id: requestId,
    p_accept: accept,
  })
  if (error) throw error
}

export async function rateDelivery(client, requestId, stars, review = '') {
  const { error } = await client.rpc('rate_delivery', {
    p_request_id: requestId,
    p_stars: stars,
    p_review: review.trim() || null,
  })
  if (error) throw error
}

export async function loadEarningsSummary(client, userId) {
  const [{ data: deliveries, error: deliveriesError }, { data: ratings, error: ratingsError }] = await Promise.all([
    client.from(table).select('id,item,reward_inr,delivered_at,created_at,requester_name').eq('traveller_id', userId).eq('status', 'delivered').order('delivered_at', { ascending: false }),
    client.from('delivery_ratings').select('stars').eq('ratee_id', userId),
  ])
  if (deliveriesError) throw deliveriesError
  if (ratingsError) throw ratingsError
  const completed = deliveries || []
  return {
    deliveries: completed,
    total: completed.reduce((sum, item) => sum + Number(item.reward_inr || 0), 0),
    averageRating: ratings?.length ? ratings.reduce((sum, rating) => sum + Number(rating.stars), 0) / ratings.length : null,
    ratingCount: ratings?.length || 0,
  }
}

export function watchDeliveryTracking(client, userId, onChange, onError) {
  let closed = false
  const load = async () => {
    const { data, error } = await client.from('delivery_tracking').select('*')
    if (closed) return
    if (error) onError(error)
    else onChange(Object.fromEntries((data || []).map((row) => [row.request_id, row])))
  }
  load()
  const channel = client.channel(`delivery-tracking-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'delivery_tracking' }, load)
    .subscribe((status, error) => { if (status === 'CHANNEL_ERROR' && error) onError(error) })
  return () => { closed = true; client.removeChannel(channel) }
}

export async function shareDeliveryLocation(client, requestId, travellerId, longitude, latitude, accuracy) {
  const { error } = await client.from('delivery_tracking').upsert({
    request_id: requestId,
    traveller_id: travellerId,
    longitude,
    latitude,
    accuracy_m: accuracy,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'request_id' })
  if (error) throw error
}

export async function deleteDeliveryRequest(client, requestId, userId) {
  const { data, error } = await client.from(table).delete()
    .eq('id', requestId)
    .eq('requester_id', userId)
    .eq('status', 'open')
    .select('id')
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('Only your open requests can be deleted.')
}

export async function acceptDelivery(client, request, user) {
  const { data, error } = await client.from(table).update({
    status: 'accepted',
    traveller_id: user.id,
    traveller_name: user.user_metadata?.display_name || user.email?.split('@')[0] || 'Traveller',
    accepted_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }).eq('id', request.id).eq('status', 'open').neq('requester_id', user.id).select('id').maybeSingle()
  if (error) throw error
  if (!data) throw new Error('This request was already accepted or is no longer available.')
}

export async function updateDeliveryStatus(client, deliveryId, userId, status) {
  const { error } = await client.from(table).update({ status, updated_at: new Date().toISOString() })
    .eq('id', deliveryId).eq('traveller_id', userId)
  if (error) throw error
}
