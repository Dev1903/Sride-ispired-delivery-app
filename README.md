# Wayfarer

Wayfarer connects people already travelling a route with people who need an item carried along it. Travellers publish a journey; requesters post an item that is ready for pickup; Wayfarer checks the actual road route, detour, carrying capacity, and deadline before showing a match.

The app uses Next.js App Router, Supabase for authentication and persistent data, Mapbox for place search and road directions, and OpenStreetMap tiles for maps.

## Start from a fresh checkout

### 1. Install prerequisites

- Install Git.
- Install Node.js 20 LTS or newer with npm.
- Create a Supabase project and a Mapbox account if you want persistent accounts, place suggestions, and road-based matching.

### 2. Get the project running

Open a terminal in this folder and run:

```sh
npm install
```

Copy the example environment file to the local environment file.

PowerShell:

```powershell
Copy-Item .env.example .env.local
```

macOS/Linux:

```sh
cp .env.example .env.local
```

Start the development server:

```sh
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Next.js routes `/` to `/overview`; the sidebar pages are `/journeys`, `/deliveries`, `/earnings`, `/history`, and `/settings`.

### 3. Connect Supabase

1. In Supabase, open **Project Settings → API** and copy the project URL and publishable key. The legacy anon key also works.
2. Put them in `.env.local`:

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-publishable-or-anon-key
   NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN=
   ```

3. In **Authentication → URL Configuration**, set the local site URL to `http://localhost:3000` and add it to the allowed redirect URLs. Enable the Email provider. For local testing, decide whether email confirmation should be enabled; when enabled, complete the confirmation link before signing in.
4. In **SQL Editor**, run [`supabase/schema.sql`](./supabase/schema.sql) once. This creates the core tables, PostGIS route matching, row-level security policies, private delivery locations, and deadline negotiation functions.
5. Run each migration below once, in this order. Paste each whole file into SQL Editor and run it:

   1. [`20261210_request_edits_and_deadline_negotiation.sql`](./supabase/migrations/20261210_request_edits_and_deadline_negotiation.sql)
   2. [`20261210_delete_journey.sql`](./supabase/migrations/20261210_delete_journey.sql)
   3. [`20261210_in_app_notifications.sql`](./supabase/migrations/20261210_in_app_notifications.sql)
   4. [`20261210_earnings_negotiation_ratings.sql`](./supabase/migrations/20261210_earnings_negotiation_ratings.sql)
   5. [`20261210_traveller_rating_profiles.sql`](./supabase/migrations/20261210_traveller_rating_profiles.sql)
   6. [`20261210_profile_avatar_storage.sql`](./supabase/migrations/20261210_profile_avatar_storage.sql)
   7. [`20261210_delivery_tracking.sql`](./supabase/migrations/20261210_delivery_tracking.sql)

   These migrations add request editing and deadline negotiation, journey deletion, notifications, fee counteroffers and ratings, public rating summaries, profile photo storage, and live delivery tracking. For a new project, apply them after the base schema. For an existing project, apply only migrations that have not already been run.
6. Restart `npm run dev` after editing `.env.local`. Create an account from the profile menu and sign in.

Never put a Supabase service-role key in `.env.local` or browser code. Only the public publishable/anon key belongs in this client application. Keep `.env.local` private; it is excluded from Git.

### 4. Enable place search and road routing

1. Create a public Mapbox access token with Geocoding and Directions access.
2. Restrict that token to your local and deployed website origins in Mapbox settings.
3. Set `NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN` in `.env.local`, then restart the server.

The app uses Mapbox to suggest places and calculate driving routes and detours. OpenStreetMap provides the visible map tiles and attribution. The public OpenStreetMap tile service is suitable for development and light use; production traffic should use a tile provider or hosted tiles with terms that fit your usage.

## First end-to-end test

Use two separate browser profiles (or one normal window and one private window) so the traveller and requester are different users.

1. Create and sign in to a traveller account. Select **Traveller** mode and publish a journey with a departure time in the future, an origin and destination selected from the place suggestions, a detour limit, and a carrying capacity.
2. Sign in to a different requester account. Select **Requester** mode and create a request with an item, pickup and delivery locations, weight, deadline, and reward. Select both suggested places rather than leaving plain text in the fields.
3. Check the traveller Overview. A match should appear only when both stops fit the actual road route and detour/capacity rules. A request whose deadline is too early is excluded; an eligible traveller may propose a later deadline for requester approval.
4. Accept a compatible request. From the traveller’s Deliveries page, use the arrival prompts to mark pickup, start delivery, and mark delivered. Allow location access if you want the live location and route-progress estimate.
5. In the requester account, check Deliveries for status updates and notifications. Confirm receipt and rate the traveller after delivery. The completed item should appear in History, and the traveller’s fee should appear in Earnings.

For a quick visual check without accounts, the app can render bundled sample requests when Supabase is not configured. Persisted journey/request creation, cross-user matching, notifications, delivery lifecycle, ratings, and earnings require Supabase authentication and the SQL setup above. Mapbox suggestions and road routing require a Mapbox token.

## Project layout

- `src/app` — Next.js App Router layout and route entry.
- `src/features/dashboard` — workspace shell, navigation, and page components.
- `src/features/deliveries`, `src/features/maps`, `src/features/profiles` — product-specific UI and behavior.
- `src/shared/ui` — reusable panels, icons, and authentication UI.
- `src/supabase` — database access, realtime subscriptions, and persistence.
- `src/routing` — geocoding, road directions, route matching, delivery timing, and progress calculations.
- `src/data` — bundled sample data for local visual development.
- `supabase/schema.sql` and `supabase/migrations` — database schema and incremental setup scripts.

Keep feature behavior in the matching feature folder, reusable presentation in `src/shared/ui`, route calculations in `src/routing`, and database calls in `src/supabase`.

## Common commands

```sh
npm run dev     # Start the local development server
npm run lint    # Run ESLint on src
npm run build   # Create the production build
npm run start   # Serve the production build locally
```

## Install Wayfarer as a PWA

The App Router manifest and app icons make Wayfarer installable on supported browsers. The service worker is registered only in production, so it does not interfere with Next.js development or hot reload. On localhost, run a production build and `npm run start` to try the install flow; deployed sites must use HTTPS.

When a deployment changes the service worker, the browser downloads the new worker in the background. Wayfarer shows a **Refresh** prompt after the new version is ready, and reloads into it when the user chooses the prompt. The app checks for updates when opened, when the tab becomes visible, and periodically while it remains open.

If a network request fails during a full page load, the service worker shows the offline page. Journey, delivery, map, and Supabase data still need an internet connection; this is not offline data synchronization. Browser install prompts vary by platform. On iPhone/iPad, use Safari’s **Share → Add to Home Screen** because iOS does not expose Chrome’s `beforeinstallprompt` event.

PWA files: `src/app/manifest.js`, `src/shared/pwa/PwaManager.jsx`, `public/sw.js`, and the icons/offline page in `public/`.

## Matching and fee details

The app geocodes the journey endpoints and uses Mapbox road geometry. PostGIS narrows candidates whose pickup and delivery stops fall within the route corridor; Mapbox then calculates the added distance and duration for the route through both stops and the destination. The app checks detour, carrying capacity, and delivery deadline, then ranks eligible requests by reward relative to detour.

The suggested fee is ₹25 base + ₹5/km + ₹8/kg, rounded up to ₹10, with a ₹40 minimum. A traveller can counter the fee; the requester can accept or reject the offer. A deadline proposal also needs requester approval. Earnings are recorded after delivery completion.

## Current service limits

- For the API-by-API free-tier quotas, estimated request volume, sample Mapbox overage calculations, and operating restrictions, see [the free-tier usage and billing report](./docs/FREE_TIER_USAGE.md).
- Online payment collection and traveller cash-out are not connected to a payment provider.
- Identity checks, push notifications, disputes, and production-grade fraud prevention still need service integrations and operational policies.
- Browser-side Mapbox routing makes multiple route requests per match; use a server-side function and provider limits as traffic grows.
- Precise delivery coordinates are stored separately under row-level security. Review coordinate exposure, rate limits, and abuse protections before public launch.
