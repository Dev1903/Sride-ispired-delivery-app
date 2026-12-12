const geocodeUrl = 'https://api.mapbox.com/search/geocode/v6/forward'
const osmGeocodeUrl = 'https://photon.komoot.io/api/'
const directionsUrl = 'https://api.mapbox.com/directions/v5/mapbox/driving'

function requireToken(token) {
  if (!token) throw new Error('Add a Mapbox access token to .env.local to enable address search and road routing.')
}

export async function geocodeAddress(value, token) {
  try {
    const osmUrl = new URL(osmGeocodeUrl)
    osmUrl.searchParams.set('q', value)
    osmUrl.searchParams.set('lang', 'en')
    osmUrl.searchParams.set('limit', '1')
    const osmResponse = await fetch(osmUrl)
    const osmResult = await osmResponse.json()
    const osmFeature = osmResult.features?.[0]
    if (osmResponse.ok && osmFeature?.geometry?.coordinates?.length === 2) {
      const properties = osmFeature.properties || {}
      const area = properties.city || properties.locality || properties.district || properties.county || properties.state || value
      const street = [properties.housenumber, properties.street].filter(Boolean).join(' ')
      return {
        coordinates: osmFeature.geometry.coordinates,
        label: [properties.name, street, area, properties.state, properties.postcode, properties.country]
          .filter((part, index, parts) => part && parts.indexOf(part) === index).join(', ') || value,
        area,
        source: 'OpenStreetMap',
      }
    }
  } catch {
    // Fall through to Mapbox address geocoding if the OSM search service is unavailable.
  }
  requireToken(token)
  const url = new URL(geocodeUrl)
  url.searchParams.set('q', value)
  url.searchParams.set('country', 'in')
  url.searchParams.set('limit', '1')
  url.searchParams.set('access_token', token)
  const response = await fetch(url)
  const result = await response.json()
  if (!response.ok) throw new Error(result.message || 'Could not find that address.')
  const feature = result.features?.[0]
  if (!feature) throw new Error(`No map result found for “${value}”. Try a more specific address.`)
  const placeContext = feature.properties.context || {}
  const addressParts = value.split(',').map((part) => part.trim()).filter(Boolean)
  return {
    coordinates: feature.geometry.coordinates,
    label: feature.properties.full_address || feature.properties.place_formatted || feature.properties.name || value,
    area: placeContext.place?.name || placeContext.locality?.name || placeContext.district?.name || placeContext.region?.name || addressParts.at(-1) || value,
  }
}

export async function getDrivingRoute(coordinates, token) {
  requireToken(token)
  const points = coordinates.map(([lng, lat]) => `${lng},${lat}`).join(';')
  const url = `${directionsUrl}/${points}?overview=full&geometries=geojson&steps=false&access_token=${encodeURIComponent(token)}`
  const response = await fetch(url)
  const result = await response.json()
  if (!response.ok || result.code !== 'Ok' || !result.routes?.[0]) {
    throw new Error(result.message || 'The road routing service could not calculate this trip.')
  }
  return result.routes[0]
}

export function suggestDeliveryFee(distanceKm, weightKg = 0.5) {
  const base = 25
  const distance = Math.max(0, Number(distanceKm) || 0) * 5
  const weight = Math.max(0, Number(weightKg) || 0) * 8
  return Math.max(40, Math.ceil((base + distance + weight) / 10) * 10)
}

export async function buildJourneyRoute(from, to, token, originSelection = null, destinationSelection = null) {
  const [origin, destination] = await Promise.all([
    originSelection || geocodeAddress(from, token),
    destinationSelection || geocodeAddress(to, token),
  ])
  const route = await getDrivingRoute([origin.coordinates, destination.coordinates], token)
  return {
    startCoordinates: origin.coordinates,
    destinationCoordinates: destination.coordinates,
    geometry: route.geometry,
    distanceKm: route.distance / 1000,
    durationMinutes: route.duration / 60,
  }
}

export async function matchRequestsToJourney(journey, requests, token, onDiagnostics) {
  if (!journey.startCoordinates || !journey.destinationCoordinates || !journey.geometry) return []
  const baseDistance = journey.distanceKm * 1000
  const baseDuration = journey.durationMinutes * 60
  let routeError = null
  const rejected = { missingCoordinates: 0, capacity: 0, deadline: 0, detour: 0, routing: 0 }
  const results = await Promise.all(requests.map(async (request) => {
    if (!request.pickupCoordinates || !request.deliveryCoordinates) { rejected.missingCoordinates += 1; return null }
    if (request.weightKg && request.weightKg > (journey.maxCarryKg ?? 5)) { rejected.capacity += 1; return null }
    try {
      const route = await getDrivingRoute([
        journey.startCoordinates,
        request.pickupCoordinates,
        request.deliveryCoordinates,
        journey.destinationCoordinates,
      ], token)
      const extraKm = Math.max(0, (route.distance - baseDistance) / 1000)
      const extraMinutes = Math.max(0, (route.duration - baseDuration) / 60)
      const arrival = Date.parse(journey.departureAt || new Date().toISOString()) + route.duration * 1000
      const deadlineMissed = request.deadline && Number.isFinite(Date.parse(request.deadline)) && arrival > Date.parse(request.deadline)
      if (deadlineMissed) rejected.deadline += 1
      if (extraKm > (journey.maxDetourKm ?? 15) || extraMinutes > (journey.maxDetourMinutes ?? 90)) { rejected.detour += 1; return null }
      return {
        ...request,
        detour: Number(extraKm.toFixed(1)),
        minutes: Math.round(extraMinutes),
        detourGeometry: route.geometry,
        deadlineMissed: Boolean(deadlineMissed),
        estimatedArrival: new Date(arrival).toISOString(),
        routeScore: request.reward / Math.max(extraKm, 0.5),
      }
    } catch (error) {
      routeError = error
      rejected.routing += 1
      return null
    }
  }))
  if (requests.length && routeError && results.every((result) => !result)) throw routeError
  const matches = results.filter(Boolean).sort((a, b) => b.routeScore - a.routeScore)
  onDiagnostics?.({ candidateCount: requests.length, matchCount: matches.length, rejected })
  return matches
}
