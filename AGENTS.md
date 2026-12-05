# Scoop'd! — Project Guide for AI Assistants

## Overview
Scoop'd! is a mobile-first Progressive Web App (PWA) for logging, rating, and discovering ice cream scoops, parlors, and pints with friends.

## Tech Stack
- **Frontend:** React + Vite + Tailwind CSS (v4) + `lucide-react` icons
- **Backend / Auth / DB:** Supabase (`@supabase/supabase-js`)
- **Maps & Parlor Search:** Leaflet + OpenStreetMap / Overpass API / Nominatim
- **Hosting & CI:** Vercel (auto-deploys from `main`) + GitHub Actions (Supabase free-tier keep-alive cron)

## Local Commands
- `npm install` — Install dependencies
- `npm run dev` — Start local Vite dev server (`http://localhost:5173`)
- `npm run build` — Verify production bundle builds cleanly before pushing

## Key Repository Structure
- `index.html` — Entry HTML with PWA meta tags, `manifest.webmanifest` link, and `/apple-touch-icon.png`
- `public/apple-touch-icon.png` — Custom waffle cone app logo used for iOS Home Screen, login emblem, and app header
- `public/manifest.webmanifest` — Web app manifest (`standalone` mode, pink theme)
- `vercel.json` — SPA fallback rewrite (`/(.*)` -> `/index.html`) so client routes never 404 on refresh
- `.github/workflows/keep-alive.yml` — Scheduled workflow (every 3 days) pinging Supabase REST API using repo secrets so the free-tier database stays active
- `src/lib/supabase.js` — Initialized Supabase client (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`)
- `src/App.jsx` — Auth flow, main 3-tab shell (`feed` | `nearby` | `profile`), feed filtering (`all` vs `following`), and lazy-loaded modals/views
- `src/components/ScoopCard.jsx` — Feed card displaying check-in details, ratings, reactions, comments, and edit triggers
- `src/components/LogScoopModal.jsx` — Modal for logging a new scoop check-in (accepts `initialMakerName` when launched from Nearby)
- `src/components/EditCheckInModal.jsx` — Modal for editing/deleting an existing scoop check-in
- `src/components/FriendsModal.jsx` — Search and follow/unfollow other scoopers
- `src/components/ProfileView.jsx` — User stats, profile settings, and personal scoop history
- `src/components/NearbyParlorsView.jsx` — Leaflet map + nearby ice cream parlor discovery

## Supabase Data Model (Core Tables)
- `profiles` — User profiles (`id`, `username`, `display_name`)
- `follows` — Social graph (`follower_id`, `following_id`)
- `makers` — Parlors and brands (`name`, `type`, `city`, `country`, coordinates)
- `flavors` — Flavors tied to a maker (`name`, `base_style`, `maker_id`)
- `check_ins` — User scoop logs/ratings linked to `profiles` and `flavors`
- `reactions` & `comments` — Social interactions on `check_ins`

## Architecture Guardrails & Conventions
1. **Never hardcode secrets:** Always read `import.meta.env.VITE_SUPABASE_URL` and `import.meta.env.VITE_SUPABASE_ANON_KEY`. Never commit `.env` files or API keys.
2. **Preserve `NearbyParlorsView` performance patterns:** Keep `AbortController` request cancellation, parallel Overpass mirror racing (`Promise.any`), generous client timeouts, in-memory query caching, and local `useMemo` merging of Supabase `makers` with OSM results.
3. **Database changes come first:** Any new columns, views, or Row-Level Security (RLS) policies must be applied in the Supabase SQL Editor *before* pushing frontend code that queries them.
4. **Mobile-first PWA UI:** Keep layouts constrained cleanly (`max-w-lg mx-auto`), maintain bottom tab navigation clearance (`pb-24`), and preserve the pink/amber color palette (`pink-500`/`600`, `amber-50`).
5. **Deployment workflow:** Pushing to `main` automatically triggers a Vercel production build. For `.jsx`/`.css` edits, run `npm run build` locally first to catch syntax or bundling issues.