# Wayfarer application test report

**Date:** 10 December 2026  
**Environment:** Local Next.js development server in Chrome, desktop viewport, Supabase-configured project with no user signed in.

## Summary

The production build passes. Browser checks confirmed the main dashboard routes, mode switch, theme switch, map/geolocation view, Mapbox place suggestions, request and journey forms, form validation, notifications panel, profile menu, and sign-in entry. The full two-account delivery lifecycle could not be exercised because the test session was unauthenticated; no test records were created in Supabase.

## Browser checks

| Area | Result | Observed behavior |
| --- | --- | --- |
| Overview | Passed | Traveller view shows journey planning and the current-location map. Requester view shows request controls without the traveller route map. |
| Dashboard navigation | Passed | Deliveries, Earnings, History, Settings, and Overview opened at their expected URLs. |
| Traveller/requester mode | Passed | Switching modes changed the Overview content and the account mode label. The test session was returned to traveller mode. |
| Theme | Passed | Dark mode changed the page and footer to dark colors; switching back restored the light theme. |
| GPS/map | Passed | Browser location became available and the map showed the current-position marker over OpenStreetMap tiles. |
| Place suggestions | Passed | Entering “Kolkata” in the journey origin field returned Mapbox suggestions, including “Kolkata, West Bengal, India.” |
| Journey form | Partial | Form opened and showed origin/destination suggestions, date/time, detour, and capacity inputs. Publishing was not attempted because the session was unauthenticated. |
| Delivery request form | Partial | Form opened and browser required-field validation fired when submitted empty. No request was created. |
| Notifications | Partial | Panel opened and showed the signed-out state (“Sign in to see your delivery updates”). Persistent notifications and read/unread changes need an authenticated account. |
| Profile/account menu | Partial | Profile card, account settings link, appearance control, mode choices, and sign-in action were visible. Sign-in dialog opened. Profile editing, photo upload, and password change were not attempted without an account. |
| Deliveries | Partial | Empty state and “Find more” entry were visible. Accept/reject, edits, fee/deadline negotiation, lifecycle actions, and tracking require seeded authenticated records. |
| Earnings and History | Partial | Empty states loaded. The earnings label was corrected and verified as “0 completed deliveries.” Real totals and rating history require completed deliveries. |
| Responsive mobile layout | Not tested | This run used a desktop viewport; mobile viewport behavior needs a separate pass. |

## Fixes made during the run

- Replaced the hard-coded “Tuesday, 8 December” Overview label with the current localized date. Verified in the browser as “Thursday, 10 December.”
- Fixed pluralization in the Earnings summary (“0 completed deliveries”).
- Added the Node `process` global to the ESLint environment so Next.js public environment variable references are recognized.
- Rewrote the README with fresh-checkout setup, environment variables, Supabase schema/migration order, Mapbox configuration, and a two-account manual test flow.

## Command checks

- `npm run build` — **Passed**. Next.js compiled and generated the App Router output successfully.
- `npm run lint` — **Failed**. ESLint reports 9 errors and 11 warnings. The errors are from the React Hooks plugin’s `set-state-in-effect` rule on existing state-reset/location/route effects, plus `purity` for the tracking clock initialization. Warnings include effect dependency issues. These remain to be refactored; the rules were not disabled to make lint appear clean.

## Remaining verification

To complete an authenticated end-to-end run, use two test accounts and follow the README’s **First end-to-end test** steps. That verifies real Supabase persistence, route matching between accounts, status notifications, delivery tracking, deadline/fee negotiation, confirmation, ratings, history, and earnings. Do this in a test Supabase project or with disposable test records so existing data is not affected.

## Authenticated retest — 10 December 2026

The account was signed in for this follow-up. The History screen loaded successfully with six completed deliveries, delivery routes, fees, and rating acknowledgements. The header showed 13 unread notifications, confirming the authenticated notification count was available. No records or account settings were changed.

| Area | Retest result | Notes |
| --- | --- | --- |
| History | Passed | Six completed delivery records and their route/fee details rendered from the signed-in account. |
| Notifications | Passed | Header reported 13 unread notifications. Opened the panel and visually confirmed it renders above the page below the header, with notification content and the “Mark all read” action. No notifications were marked read. |
| Deliveries, Earnings, Settings, and Overview | Not retested | Browser navigation clicks were intercepted by the foreground window; no account data was modified to work around it. |
| Delivery lifecycle and matching | Not retested | These actions would change real delivery state and need a second test account or disposable records to verify safely. |

The notification panel was moved into a document-level portal and given a fixed viewport position so parent stacking contexts cannot hide it behind the sticky header. The app build passes after this update.

## Two-account route and location retest — 10 December 2026

Tested the signed-in Example 1 traveller and Example 2 requester in separate Chrome windows. The request and journey below were created only for this test and remain in the respective accounts.

| Area | Retest result | Notes |
| --- | --- | --- |
| Request creation | Passed | Example 2 created **“Wayfarer test book”**, Barasat Station Rd → Krishnanagar, 0.5 kg, ₹480, requested by 11 Dec 2026 at 2:00 PM. The requester page showed the new active request. |
| Journey and route matching | Passed | Example 1 published Kolkata → Krishnanagar for 11 Dec 2026 at 9:00 AM, with 5 kg capacity and the UI showing up to 15 km detour. Its match list found the Example 2 request as **GREAT MATCH**, displayed pickup/drop locations and route map, and showed 1 matching request. |
| Detour and timing estimate | Partial | The match card showed +0 km detour and +85 min, with an estimated arrival of 2:35 PM against the request’s 2:00 PM deadline. The traveller was offered the later-deadline proposal flow. The journey card displayed 15 km detour while the Overview showed 30 km; investigate this inconsistent detour value. |
| Deadline negotiation | Passed | Example 1 proposed a revised 3:05 PM deadline. Example 2’s request updated to “Deadline proposed,” displayed the traveller and proposed time, and showed Accept/Decline controls. The requester header’s unread count increased from 13 to 14. Acceptance/decline was not completed. |
| Live location updates and progress slider | Not verified | No browser GPS permission was granted during this run and no real coordinates were shared. The journey Overview showed the location-progress text and route, but the slider was not moved with a synthetic coordinate. A safe follow-up needs Chrome’s simulated location or explicit test-coordinate entry, then verify both traveller progress and requester tracking. |
| Pickup, in-transit, delivery, rating, history, and earnings | Not verified | The deadline proposal was left pending, so the delivery lifecycle was not advanced. Existing account history was not modified. |

No existing records were deleted. The new request is intentionally still pending the proposed-deadline response; the test journey is published. These are real records in the signed-in Supabase accounts, not isolated mock data.

## Two-account lifecycle and rating retest — 10 December 2026

Follow-up using the same Example 1 traveller and Example 2 requester test accounts. This section supersedes the earlier “not verified” results for deadline acceptance and the delivery lifecycle. The test delivery was completed and rated.

| Area | Retest result | Notes |
| --- | --- | --- |
| Deadline negotiation | Passed | Example 2 accepted Example 1’s proposed 3:05 PM deadline. The requester saw the accepted state and the agreed delivery time. |
| Assigned delivery and route | Passed | After refreshing the traveller’s Deliveries page, “Wayfarer test book” appeared as an assigned delivery. The Overview showed the trip with delivery stops and an external Google Maps directions link including the pickup and drop-off as waypoints. |
| Pickup and transit actions | Passed | Example 1 marked the test item picked up, then started delivery. The app confirmed both actions and showed **In transit** to Example 2. Browser location access was blocked for this portion. |
| Requester tracking before delivery date | Passed | On 10 Dec, Example 2’s tracking dialog displayed “Tracking opens on 11 Dec,” matching the scheduled delivery date, while the request itself showed **In transit**. |
| Mark delivered and requester completion | Passed | Example 1 marked the item delivered and received the success notification. After refreshing Example 2, the request moved to completed/history and the **How was your delivery?** rating dialog appeared. |
| Rating submission | Passed | Example 2 submitted a 5-star rating with the note “Cross-account delivery lifecycle test.” The app confirmed “Thanks for rating your traveller.” |
| Live location updates and progress slider | Still not verified | Chrome location remained blocked, and no actual or simulated coordinates were sent. Status transitions and route waypoints were verified, but GPS-driven traveller progress and the corresponding requester progress slider still need a controlled simulated-location test. |

The test delivery was intentionally completed and rated, so it is now a historical test record rather than an active request. No actual device location was shared.
