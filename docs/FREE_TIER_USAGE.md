# Wayfarer API usage and free-tier budget

**Reviewed:** 10 December 2026  
**Scope:** Current code under `src/`, Supabase schema/migrations, and external services referenced by the app. Prices are USD before taxes and may change. This is a code-based estimate, not a reading of the live Supabase or Mapbox account usage dashboards.

## Executive summary

The application currently has two usage-metered service integrations:

1. **Supabase** for authentication, Postgres/PostGIS, file storage, and Realtime notifications/tracking.
2. **Mapbox** for address search/geocoding and road Directions. The app currently uses OpenStreetMap raster tiles for the visual map, so it does **not** consume Mapbox map-load quota.

At low test usage, the listed API calls can fit inside Supabase Free and Mapbox's temporary-geocoding and Directions free allowances. However, the current route recalculation behavior can generate many Directions requests, Mapbox has no hard monthly spend cap, and some current Mapbox data-storage/display rules may not fit the app's persisted-coordinate + OSM-map design. The free quota is not a production cost guarantee.

## Integrations found in the project

| Service | Current use in Wayfarer | Metered unit / current free allowance | Cost and restrictions |
| --- | --- | --- | --- |
| Supabase Postgres/PostGIS, Auth, Storage, Realtime | Accounts, journeys, requests, ratings, notifications, delivery tracking, avatar uploads, route-match RPCs | Free plan: 50,000 MAU; 500 MB database; 1 GB file storage; 5 GB uncached plus 5 GB cached egress; 2 million Realtime messages/month; 200 peak Realtime connections; 500,000 Edge Function invocations/month. The app currently uses no Edge Functions. | $0 while within quotas. Free projects can be restricted when quotas are exceeded and can pause after about a week of low database activity. Free has no automatic daily database backups. API request count itself is listed as unlimited; storage, bandwidth, Realtime, and project health remain finite. [Current pricing](https://supabase.com/pricing), [billing limits](https://supabase.com/docs/guides/platform/billing-on-supabase), [Realtime quotas](https://supabase.com/docs/guides/realtime/pricing), [free-project pausing](https://supabase.com/docs/guides/platform/free-project-pausing) |
| Mapbox Temporary Geocoding v6 | Suggestions in `LocationAutocomplete`; fallback address lookups when a place was not selected | 100,000 requests/month free; autocomplete requests are billed one per settled query sent by the app. | Above the free band, current listed price is $0.75/1,000 in the next tier (up to 500k). A typed location can produce multiple API requests if the user pauses while typing. Temporary results may not be retained for later reuse. [Pricing](https://www.mapbox.com/pricing), [autocomplete billing](https://docs.mapbox.com/api/search/geocoding/) |
| Mapbox Directions | Journey save/edit, delivery-request fee calculation, every matched candidate route, route popup, and live requester route estimate | 100,000 requests/month free. Each request with multiple waypoints still counts as one request. | Above the free band, current listed price is $2/1,000 in the next tier (up to 500k). [Pricing](https://www.mapbox.com/pricing), [request limits](https://docs.mapbox.com/api/navigation/directions/) |
| OpenStreetMap standard tiles | Visible Leaflet map backgrounds | No paid API quota; community tile service, best-effort, no SLA or guaranteed capacity. | Follow the exact tile URL, visible attribution, normal browser caching, and no bulk prefetch/offline download. The map tile URL was changed in this review to the required canonical host. [Tile policy](https://operations.osmfoundation.org/policies/tiles/) |
| Browser Geolocation | Device position and traveller progress | Browser/device capability; no paid API request from Wayfarer. | Requires the user’s location permission and HTTPS in deployed environments. Position updates can indirectly cause Supabase writes and Mapbox Directions requests. |
| Google Maps directions links | Opens turn-by-turn route in Google Maps from the traveller route UI | No Google Maps Platform API is called by the current link. | A normal Maps URL is not a Directions API request. |
| Google Fonts, cdnjs Font Awesome, Tailwind Play CDN | Font, icon stylesheet, and Tailwind runtime assets | No app API key or provider API quota is used by Wayfarer code. | These are external network dependencies and can affect availability/page performance. Tailwind’s Play CDN is documented for development, not production. [Tailwind Play CDN](https://tailwindcss.com/docs/installation/play-cdn) |
| Push notifications / payment provider | Not implemented | No push or payment API usage today. | In-app notifications are Postgres + Realtime. Delivery fees/earnings are recorded as app data; no real payment is charged or paid out. |
| Website hosting and domain | Not identifiable from the repository | Depends on the configured deployment provider, build minutes, bandwidth, function usage, and domain registrar. | GitHub is the source repository, not necessarily the website host. If the site is on Vercel Hobby, note that Hobby is restricted to personal/non-commercial use. Tell me the actual host for an exact hosting line item. [Vercel Hobby terms](https://vercel.com/docs/plans/hobby) |

## Request-count model from the current code

Let:

- `S` = number of autocomplete queries the browser actually sends (one per query value that remains unchanged for the 350 ms debounce after at least 3 characters).
- `F` = fallback geocodes submitted for text fields without a selected suggestion, from 0 to 2 per form.
- `C` = route-matched request candidates returned to one traveller by the PostGIS matching RPC.
- `E` = number of database delivery-request change events while that traveller has an active journey.
- `L` = number of traveller position updates while the route popup is open or requester tracking is actively displaying a live estimate.

Approximate app calls:

| Action | Geocoding requests | Directions requests | Supabase activity |
| --- | ---: | ---: | --- |
| Autocomplete | `S` | 0 | 0 |
| Save/edit a journey with both place suggestions selected | 0 | 1 | One journey upsert, plus initial journey/matching subscriptions |
| Submit a delivery request with both suggestions selected | 0 | 1 for the road-distance fee calculation | One request RPC/insert; this triggers matching for active traveller journeys |
| Evaluate matches for one journey | 0 | Up to `C` | One PostGIS RPC per `E` route-match trigger, followed by candidate route calculations |
| Open the requester’s tracking details | 0 | About 1 baseline route, plus up to `L` route recalculations while live updates arrive | Tracking and delivery records are watched through Realtime |
| Open the traveller’s route popup | 0 | 1 initially, then potentially 1 per changed GPS position while the popup remains open | Location may be written to `delivery_tracking` during an active delivery |

For a small first pairing with one traveller, one journey, one request, and one eligible candidate, expect roughly **3 Directions requests** for journey creation + requester fee estimate + matching, plus autocomplete searches. Opening both tracking/route views can add more. Status changes and other delivery-request database changes can repeat the match evaluation.

### Main free-tier risk in this implementation

`watchRouteMatches` subscribes to changes on the `delivery_requests` table. Each matching change invokes the PostGIS match RPC, then `matchRequestsToJourney` calls Directions once for every returned candidate. Across `T` active traveller journeys, `C` matching candidates, and `E` request-table events, a rough upper model is:

```text
Directions for live matching ≈ T × C × E
```

The implementation does not currently cache those route results or debounce the realtime-triggered matching work. Also, `TravellerDeliveryRoute` recalculates the road route when its current-location coordinates change, and `RequesterDeliveryTimeline` recalculates an estimate when the tracking timestamp changes. This is the largest avoidable API-cost risk.

The location-share guard normally limits writes when the traveller moves less than 150 metres, but a movement of 150 metres or more bypasses the one-minute interval condition. A fast GPS stream can therefore create several location writes and realtime events per minute.

## Mapbox monthly cost examples

Using the currently published next-tier prices, with both APIs above their free quotas by the same amount:

| Monthly Geocoding requests | Monthly Directions requests | Approx. charge above free quotas |
| ---: | ---: | ---: |
| 100,000 | 100,000 | $0 |
| 110,000 | 110,000 | $27.50 (10k × $0.75/1k + 10k × $2/1k) |
| 120,000 | 120,000 | $55 (20k × $0.75/1k + 20k × $2/1k) |
| 200,000 | 200,000 | $275 (100k × $0.75/1k + 100k × $2/1k) |

These examples exclude taxes and assume the next listed bands. Later volume bands have different rates; check the account’s actual usage dashboard and current price table before relying on a monthly estimate.

**Mapbox cannot enforce a monthly spend cap.** Usage emails are alerts only and do not pause requests; over-free-tier usage is billed. Set alerts below the free ceiling (for example at 70k and 90k per API) and set a human process to disable/rotate the public token if usage becomes unexpected. [Mapbox billing alerts and no-cap policy](https://docs.mapbox.com/accounts/faq/can-i-set-up-a-cap-for-monthly-spending/)

## Important provider and product restrictions

### Mapbox data terms need attention before production

This project stores coordinates returned by Mapbox in Supabase, and stores route geometry/distances from Directions in the journey record. However, the app’s Geocoding calls omit `permanent=true`, so they are temporary by default. Mapbox says temporary results cannot be stored for future use; permanent geocoding is the product for persistent database storage and has no published free tier (contact Mapbox for pricing). Its Geocoding documentation also says results must be used in conjunction with a Mapbox map, while Wayfarer currently renders the base map with OpenStreetMap tiles. **Do not assume that keeping these calls under the free request quota makes the current storage/rendering arrangement allowed.** Choose a provider/license/data-retention design that explicitly permits the intended use before production. [Temporary vs. permanent data](https://docs.mapbox.com/help/dive-deeper/understand-temporary-vs-permanent-geocoding/), [Geocoding request and use terms](https://docs.mapbox.com/api/search/geocoding/), [Geocoding pricing](https://www.mapbox.com/geocoding), [Mapbox Product Terms](https://www.mapbox.com/legal/product-terms)

Also confirm with Mapbox that its production licence fits Wayfarer’s route-based ride/delivery product. Mapbox’s general Terms of Service call out separate production licensing for certain vehicle-use applications; whether Wayfarer falls into that definition should be confirmed with Mapbox rather than inferred from the free request allowance. [Terms of Service](https://www.mapbox.com/legal/tos)

### Supabase free-plan operating limits

- There are two active Free projects per account/organization eligibility; projects with low database activity over a seven-day period may be paused.
- The built-in Auth email sender is limited to **2 emails per hour** and is for testing. It may only send to project-team addresses. A production signup/confirmation flow needs custom SMTP; that provider has its own price/free quota.
- Free projects do not include automatic daily database backups. Keep periodic offsite `supabase db dump` backups if the data matters.
- Realtime is capped at 2 million monthly messages and 200 peak connections on Free. Current code opens about five logical channels for a signed-in dashboard (auth/account data, notifications, journey, route matches, deliveries, and tracking; some subscriptions share a channel), and row events can trigger extra database reads. Multiple tabs/devices each add connections.
- Free-tier quota overflow is handled by usage restrictions, not an automatic paid overage invoice; a restricted project can lose writes or API access until usage resets or the plan changes. [Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits), [backups](https://supabase.com/docs/guides/platform/backups), [billing restrictions](https://supabase.com/docs/guides/platform/billing-faq)

### OpenStreetMap tile policy

The map is a human-operated interactive map, not an offline tile download. In this review the Leaflet URL was changed to the required canonical `https://tile.openstreetmap.org/{z}/{x}/{y}.png`; attribution remains visible. Keep ordinary caching enabled, never prefetch regions or add an offline map download, and plan to move to a hosted tile provider with terms/support suitable for launch traffic. OSM’s standard public tile servers are community-funded, best-effort, and can block abusive or excessive traffic without notice. [Official tile policy](https://operations.osmfoundation.org/policies/tiles/)

## Recommendations to stay inside free allowances

1. **Resolve the Mapbox storage/display/licensing fit first.** If the all-free requirement is strict, choose a geocoder/routing provider whose terms permit storing user-selected coordinates and rendering routes over the chosen map tiles, or redesign to avoid retaining provider-derived results. Do not switch to an unlicensed Nominatim public endpoint for autocomplete; its public service has strict use limits and is not a production geocoding backend.
2. **Reduce Mapbox request frequency:** raise autocomplete debounce, keep the minimum-character guard, cancel stale requests, do not geocode again after a valid selection, and cache only data the provider’s terms explicitly allow you to cache.
3. **Stop routing on every GPS fix:** calculate route progress against the saved route locally; only request a new route after a meaningful stop/route change. In requester tracking, calculate an initial route once and update remaining distance locally from the location point.
4. **Make matching event-driven and bounded:** debounce Supabase change bursts, filter to requests relevant to the journey, and only call Directions for requests that pass a cheap PostGIS/straight-line prefilter. Avoid routing all candidates again for unrelated status or rating changes.
5. **Protect tokens:** make separate development and production public tokens, allowlist localhost and the production origin, restrict public scopes to what is necessary, and set Mapbox usage alerts. A `NEXT_PUBLIC_` token is visible in the browser, so it must remain a restricted public token—never put a secret token there. [Token URL restrictions](https://docs.mapbox.com/accounts/guides/tokens/)
6. **Watch Supabase usage** in the organization Usage and Reports dashboards, export backups periodically, use custom SMTP only when email volume needs it, and keep old avatar uploads/unused test records from growing without bound.
7. **Replace Tailwind Play CDN for production** with generated CSS despite there being no per-API charge. Tailwind explicitly says Play CDN is for development, and relying on third-party CSS/JS CDNs adds availability and performance risk.
8. **Identify the website host.** No Vercel, Netlify, or other deployment integration is defined in the repository, so hosting, build minutes, bandwidth, custom domain, and domain-renewal costs cannot be computed from this project alone.

## What “all-free” means here

For a non-commercial prototype with very low traffic, no paid SMTP, no payments, limited live routing, and no production reliability requirement, monthly software/service charges can plausibly remain at **$0** under the cited request/storage quotas. For a real startup used by customers, “free tier” is conditional: Mapbox may require a licence/paid geocoding for persistent coordinates; its overage has no hard spend stop; OSM tiles have no availability guarantee; Supabase can pause or restrict a free project and has no automatic backups; and the app host may not allow commercial use on its free tier. Budget based on live dashboards and the product terms, not only the API free counters.
