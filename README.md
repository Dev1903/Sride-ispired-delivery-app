# Wayfarer

Wayfarer is a React + Vite route-sharing and crowdsourced delivery prototype. It uses Firebase Authentication and Cloud Firestore when a Firebase web app is configured. Without Firebase settings, it falls back to the local sample data so the UI still runs.

## Run locally

```sh
npm install
npm run dev
```

## Connect a Firebase project

1. Create a project in the [Firebase console](https://console.firebase.google.com/).
2. Add a **Web app** to the project and copy its Firebase config values.
3. Enable **Authentication → Sign-in method → Email/Password**.
4. Create a **Cloud Firestore** database. Choose a region close to your users; `asia-south1` (Mumbai) is a practical starting point for Kolkata traffic. The database region cannot be changed later.
5. Copy `.env.example` to `.env.local` and replace each placeholder with the Web app config values. These `VITE_` values are public client configuration, not server secrets. Never put Admin SDK keys or service account JSON in this file.
6. In Firebase Console → **Firestore Database → Rules**, paste the contents of [`firestore.rules`](./firestore.rules) and publish them.
7. Restart the Vite server with `npm run dev`. When all six config values are present, the app switches from demo data to Firebase mode. Use **Sign in** in the top bar to create an account or sign in.

## What is connected

- Firebase Authentication: email/password account creation and sign-in.
- Firestore `deliveryRequests`: publish pickup-ready requests, subscribe to open requests, accept a request transactionally, and sync delivery status changes in real time.
- Firestore `journeys`: save and listen to the signed-in traveller's journey.

## Firestore data shape

- `deliveryRequests/{autoId}` stores the item, coarse pickup/delivery areas, reward, requester ID, lifecycle status, and (after acceptance) traveller ID.
- `deliveryRequests/{autoId}/private/details` stores the precise pickup and delivery addresses. The rules allow access to the requester and the traveller after accepting.
- `journeys/{uid}` stores the signed-in traveller's current journey.

The included Firestore rules are a restrictive starting point for this prototype, not a complete production policy. Test them in the Firebase Emulator Suite before launch. In particular, keep phone numbers, exact home addresses, and other private information out of publicly readable open request documents. Consider App Check and a trusted backend (for example, Cloud Functions) before handling payouts, disputes, or other sensitive operations.

## Current limits

Firebase persistence and authentication are real once configured. The map, route geometry, route-match scores, and detour values are still sample data. The journey form currently saves location names, not coordinates; connect a maps/geocoding/routing provider before using this app to match real routes.
