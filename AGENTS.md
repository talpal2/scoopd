# Scoop'd! — Complete AI Agent Handoff & File Reference

## Pre-Edit Browser Check (Always Prompt First)
Before starting any edits or making code changes, **always prompt the user to open these three tabs/windows in their browser**:
1. **Supabase** (SQL Editor, Table Editor, Auth/RLS)
2. **Vercel** (Project deployments & logs)
3. **GitHub** (Repository branches, commits & PRs)

---

## 1. What Scoop'd! Is
Scoop'd! is a mobile-first Progressive Web App (PWA) deployed on Vercel (`https://scoopd-mu.vercel.app/`) for logging, rating, and discovering ice cream scoops, parlors, and packaged pints with friends. It combines a social check-in feed, a Leaflet-powered nearby parlor map, user profiles with interactive Scoop'd Stack towers and World Scoop Maps, tiered/secret badge progression, and parlor-level rollup views.

### Tech Stack
- **Frontend:** React + Vite + Tailwind CSS (v4) + `lucide-react`
- **Backend / Auth / DB:** Supabase (`@supabase/supabase-js`, email auth/recovery, PostgreSQL with `JSONB` columns like `flavor_breakdown` and `tasting_notes`)
- **Maps & Search:** Leaflet + CARTO basemap tiles (`VITE_CARTO_API_KEY` optional) + Geoapify primary geocoding with automatic fallback providers (OpenStreetMap / Overpass API / Nominatim)
- **Hosting & CI:** Vercel (auto-deploys from `main`) + GitHub Actions (tests, privacy tests and the robot check for every pull request, Supabase free-tier keep-alive cron every 3 days)

---

## 2. What We Have Built & Recent Changes
- **Multi-flavor & At Home check-ins:** Supports single scoops, combo ratings, and individual per-flavor ratings (`flavor_breakdown`), plus acquisition channels (`in_shop`, `parlor_takehome`, `retail`, `homemade`) and `"Scoop'd at Home!"` handling.
- **Canonical brands & chains:** Normalizes brand names (`normalizeBrandKey`), resolves catalog brands into canonical `makers` rows with `23505` race recovery, and deduplicates parlor locations (`isSameMakerLocation`). A shop's page can show its whole chain (see "Chains" below). `makers.parent_maker_id` is no longer written: it linked shops by name alone.
- **Mutual-follower friend tagging:** Loads mutual followers from `follows`, reads `check_in_tags` with joined `profiles`, and performs diffed inserts/deletes on save.
- **Badge evaluation & attribution:** Evaluates tiered and standalone badges across 10 categories, computes chronological check-in-attributed badges (excluding `Social & Community Badges` from check-in attribution), syncs to `user_badges` via idempotent upsert, and queues unlock banners/history.
- **Rating, decimal & date conventions:** `0.0`–`5.0` ratings in `0.5` steps (`sanitizeRating`), exact mean display for multi-flavor `individual` check-ins (preserving hundredths when non-zero, otherwise 1 decimal), and `Dec 14, 2026` date stamps of the day a scoop was had (`scoopDate.js`).
- **Card & modal UX:** Clean borderless cards on a cream page (`ScoopCard`), one line per flavor with the best rated first, the overall score on the photo or a drawing of the vessel when there's no photo, badges on one line, photo lightboxes, popped-out card modals, `Scoop!` reactions with an ice cream scooper icon (toggle + long-press/count modal), inline/confirmed deletes, and parlor detail modals.
- **Navigation:** The bottom bar has Feed, Shops (`NearbyParlorsView`, still `nearby` in the code), a + that logs a scoop, Friends (`FriendsView`, a full page) and Profile. The Feed keeps your place when you leave it and come back, and Back from a profile opened in Friends returns to the same search and place in Friends. All tabs share the window's scroll, so `App.jsx` saves and restores it (`scrollPlacesRef`). The top bar has the bell, plus a settings gear on your own profile (see `ProfileSettingsMenu`).

---

## 3. Core Files Reference (Detailed Breakdown)

### Application Shell & Core Components
- **`App_2.jsx` (`src/App.jsx`)** — Top-level auth/recovery flow, 4-tab navigation (`feed`, `nearby`, `friends`, `profile`), paginated feed (`FEED_PAGE_SIZE = 25`), pull-to-refresh, `all`/`following` feed filters, badge unlock banner queue + `localStorage` history, feed badge map sync, notifications menu, and lazy-loaded modals.
- **`ScoopCard.jsx` (`src/components/ScoopCard.jsx`)** — Feed check-in card and its popped-out modal: author and tagged friends, parlor and city (the full address is in the pop-out), `FlavorList`, photo or `VesselPicture`, comment, details line, badges, `Scoop!` button, comments, and owner edit/delete menu. Tapping the badges on the card lists what each was for right there; in the pop-out, tap a badge for its details. Friends' badges get their wording from `getBadgeAtLevel`, for the level the friend earned.
- **`FlavorDisplay.jsx` (`src/components/FlavorDisplay.jsx`)** — How flavors and ratings are drawn: `FlavorList` (a line per flavor; more than three fold behind "+N more flavors"), `RatingPill` (says "avg" when flavors were rated separately), and `RatingScoop`. Colors come from `src/constants/ratingColors.js`, shared with the Scoop'd Stack.
- **`NewBadgesBanner.jsx` (`src/components/NewBadgesBanner.jsx`)** — The one pop-up for badges you just earned, however many. Tapping it (or a badge in the bell) opens your profile scrolled to Award Badges (`openMyBadges` in `App.jsx`, `badgesToShow` in `ProfileView`), where the ones from the pop-up come first and say "New" until you leave.
- **`VesselPicture.jsx` (`src/components/VesselPicture.jsx`)** — Stands in for a missing photo on Feed cards, pop-outs and Past Scoops cards: a drawing for each name in `VESSELS`, with the best three flavors in their rating colors (six for a tasting flight). When adding a vessel to `VESSELS`, add its drawing here too; until then it shows the waffle cone.
- **Milkshakes** — `Milkshake` is both a style and a vessel, and picking either picks the other. Its flavors are blended, so it only ever gets one combo rating. `milkshake.js` (`src/lib/`) has the rules, tested in `tests/milkshake.test.js`, and `useMilkshake.js` runs them for both Log and Edit: change the style, vessel or rating mode through its `pickStyle`, `pickVessel` and `pickRatingMode`, never directly from a control. `MilkshakeRating.jsx` (`src/components/`) has the combo/each buttons (`RatingModePicker`, with the notice when someone taps "Rate each one" for a milkshake) and the question before separate ratings become one (`MilkshakeSwitch`). A suggested flavor never starts or undoes a milkshake (`getSuggestedStyle`).
- **Extras (toppings, mix-ins, dipped)** — What went with a whole scoop, never with one flavor. The groups and their buttons are `EXTRA_GROUPS` in `iceCreamOptions.js`. They are saved as `[{ kind, name }]` in `flavor_breakdown.extras`, so there is no database column; anything that writes `flavor_breakdown` must wrap it in `withExtras`, or the scoop loses them. `extras.js` (`src/lib/`) has the rules, tested in `tests/extras.test.js`.
  - `ExtrasPicker.jsx` (`src/components/`) is the one button, and the card it opens, in both Log and Edit. A typed extra belongs to the group it was typed in and stays on that scoop only; it never becomes a button for others.
  - `ExtrasLine` in `FlavorDisplay.jsx` is the "with hot fudge" line under the flavors: on Feed cards, pop-outs, Past Scoops and a shop's page. Searching Past Scoops finds extras too.
  - `VesselExtras.jsx` draws the app's own extras on the no-photo pictures. When adding one to `EXTRA_GROUPS`, add its drawing there; typed ones show in words only.
- **`ScoopComments.jsx` (`src/components/ScoopComments.jsx`)** — The comments on a scoop and the box to add one, used by `ScoopCard` and `PastScoopSocialRow`.
- **`MentionTextBox.jsx` (`src/components/MentionTextBox.jsx`)** — The text box where typing `@` lists the people who can be tagged, and `TaggedWords`, which shows saved words with the tags in pink. Used for comments on a scoop (`ScoopComments`) and for the scoop's own comment in both Log and Edit.
  - The people are the same ones as in the "with" friends: members who follow each other. A mention in the scoop's own comment is separate from those friends: it never adds anyone to them or counts for their badges.
  - The app only sends the words. The database reads the @usernames in them and saves the tags (`scripts/comment-tags/setup.sql`, `scripts/scoop-mentions/setup.sql`), so nobody can tag someone they shouldn't. Any other @name stays plain text. If you change what counts as an @username, change it in both scripts and in `commentTags.js` (`src/lib/`), which handles the words in the app and is tested in `tests/commentTags.test.js`.
  - In the box, a name turns pink once it will really be tagged. The words you see are drawn behind a see-through textarea, so keep the size, weight and spacing of the two the same.
- **`ScoopReactionButton.jsx` / `ScooperIcon.jsx` (`src/components/`)** — The one `Scoop!` button (tap to toggle, long-press or tap the count to see who) and its scooper icon, used by `ScoopCard` and `PastScoopSocialRow`.
- **Want to Scoop** — Shops, and flavors at a shop, that a member wants to try. A flavor always belongs to a shop.
  - `wantToScoop.js` (`src/lib/`) has the rules (what counts as the same shop or flavor, and what a logged scoop takes off), tested in `tests/wantToScoop.test.js`. `useWantToScoop.js` loads your list once in `App.jsx` and shares it: any screen can call `useWantToScoop()` for the list, `add`, `remove` and `removeScooped`.
  - `WantToScoopList.jsx` (`src/components/`) is the third tab of a profile. Someone else's shows only while they've made it public. Who can see it is picked from two buttons, Private and Public, always both in view (`ListVisibility`): an on/off switch confused people about what "on" meant. `WantToScoopAdd.jsx` is the card that saves a shop or several flavors, `WantToScoopBookmark.jsx` has the bookmark on scoops (`ScoopBookmark`, not on your own or Homemade ones) and on shops (`ShopBookmark`), and `WantToScoopNotice.jsx` is the message with Undo.
  - Log and Edit call `removeScooped` after saving. Edit passes only what is new (`getNewInEdit`), so fixing an old scoop takes nothing off.
  - Saving a shop nobody has logged never adds it to `makers`: that would show everyone a shop with no scoops, and who added it. Its details are kept on the row.
- **`CardDialog.jsx` (`src/components/CardDialog.jsx`)** — A pop-up card in the middle of the screen. Use it for new pop-ups. Every pop-up in the app is a card in the middle: nothing slides up from the bottom, which the owner doesn't like. The larger ones (`ModalShell` for Log and Edit, the shop's page, the lists, the world map) draw their own card, no taller than the space `card-space` leaves (`max-h-full`).
- **`AuthScreen.jsx` (`src/components/AuthScreen.jsx`)** — The look of the login, sign-up and password screens: the page with the logo (`AuthScreen`) and a labeled text box (`AuthField`). The state and the Supabase calls stay in `App.jsx`.
- **`PersonRow.jsx` (`src/components/PersonRow.jsx`)** — One person in a list (`PersonRow`) and the Follow button (`FollowButton`), used by `FriendsView`, `FollowingListModal` and `ScoopReactionsModal`.
- **`PullToRefresh.jsx` (`src/components/PullToRefresh.jsx`)** — Pull down from the top of any tab to refresh: the page follows the finger and a ring fills in the space above it. How heavy the pull feels and how far it has to go are in `src/lib/pullToRefresh.js`. It draws straight to the page instead of through React state, so the app isn't redrawn on every finger movement, and it holds back the phone's own bounce and refresh. It ignores pulls that start on a pop-up, a menu, the bottom bar or a map, which it knows by `.fixed`, `role="dialog"` and `.leaflet-container`.
- **`ProfileSettingsMenu.jsx` (`src/components/ProfileSettingsMenu.jsx`)** — The gear on your own profile: Notifications (`NotificationSettingsModal.jsx`: this device on or off, and a switch for each type), Map app (`MapAppSettings.jsx`, for what `shopMaps.js` saved on this device), Share Scoop'd!, Report a bug or idea, and Log out. Editing your profile is the pink Edit button in `ProfileHeaderCard`, not here.
- **`ScoopModalShared_4.jsx` (`src/components/ScoopModalShared.jsx`)** — Shared modal shell and field controls (`ModalShell`, `MakerToolbar`, `AtHomeMakerControls`, `AcquisitionChannelControls`, `NearbyParlorsPicker`, `MakerCombobox`, `NewMakerForm`, `RatingSlider`, `TastingNotesPicker`, `FriendTagPicker`, `PhotoUploadRow`) plus `deriveAcquisitionChannel` and `sanitizeRating`; passes on `formatStoreAddress` and `isCheckInAtHome` from `checkInPlace.js`.
- **`LogScoopModal_4.jsx` (`src/components/LogScoopModal.jsx`)** — Check-in creation modal for multi-flavor entries, At Home / acquisition channels, catalog/maker creation, mutual tags, and photo uploads.
- **`EditCheckInModal_4.jsx` (`src/components/EditCheckInModal.jsx`)** — Check-in editing modal preserving original `created_at` (when it was logged) while updating flavor rows, combo vs individual ratings, maker/At Home channel, coordinates, tags, notes, and photos.
- **`TagMutualsPicker.jsx` (`src/components/TagMutualsPicker.jsx`)** — Standalone/alternative mutual-follower tag picker UI.
- **`ConfirmModal.jsx` (`src/components/ConfirmModal.jsx`)** — Reusable confirmation dialog (`z-[1300]`), red for destructive actions and pink with `isDanger={false}`.
- **`ProfileView.jsx` (`src/components/ProfileView.jsx`)** — Overview, Past Scoops and Want to Scoop tabs, stats grid, Following/Followers modal trigger, World Scoop Map modal trigger, interactive Scoop'd Stack tower with rating drill-down, badge display, and multi-facet past scoop filtering/editing/deleting.
- **`PastScoopCard.jsx` (`src/components/PastScoopCard.jsx`)** — One logged scoop on a profile, used by `ProfileView` for both the Past Scoops tab and the Scoop'd Stack rating list. Flavors show through the same `FlavorList` as the Feed. Tapping the card opens the same pop-out as the feed (`onOpenCheckIn` in `App.jsx`), and the owner's edit/delete sits in a three-dot menu like `ScoopCard`.
- **`FavoriteScoopsModal.jsx` (`src/components/FavoriteScoopsModal.jsx`)** — The card that opens from Most common vessel, Favorite cone or Go-to style on any profile, with the scoops behind it, newest first. It uses the scoops `ProfileView` already loaded, so it opens at once. Tapping a scoop opens the usual pop-out on top, and closing that returns to the same place in the list.
- **`ScoopStack.jsx` (`src/components/ScoopStack.jsx`)** — The Scoop'd Stack drawing used by `ProfileView`: a waffle cone with one scoop per rating, all the same width. A scoop's height grows with its count but is scaled to fixed limits, so the tower keeps its size with thousands of logs. Unused ratings show as small buttons underneath.

- **`WalkthroughTour.jsx` (`src/components/WalkthroughTour.jsx`)** — The new-member welcome message and the seven-stop guided tour (`TOUR_STOPS`). Each stop but the last points at the element with the matching `data-tour` attribute, and `App.jsx` opens the right screen for it (`goToTourStop`). If a button with a `data-tour` attribute moves or is replaced, keep the attribute on the new one. The Shops stop doesn't open Shops, because opening it asks for location. It shows by itself once per new account. Anyone can see it again with `Show Tour` at the very bottom of their own profile's Overview.
- **`HomeScreenGuide.jsx` (`src/components/HomeScreenGuide.jsx`)** — The tour's last stop: how to add Scoop'd to the Home Screen from Safari or Chrome on iPhone and Chrome on Android. `homeScreen.js` (`src/lib/`) picks the directions for the device, and the stop is left out when the app was opened from the Home Screen. Browsers rename these buttons now and then, so check the wording against their current help pages.
- **`GettingStartedCard.jsx` (`src/components/GettingStartedCard.jsx`)** — The optional to-do list on a new member's Feed (name, picture, first scoop, follow someone). Lines tick themselves off from the member's real data. Following @talen doesn't tick "Follow a fellow scooper", because every new account already does.

### Core Libraries & Constants
- **`badgeAttribution_2.js` (`src/lib/badgeAttribution.js`)** — Chronologically sorts a user's check-ins, evaluates badge prefixes to attribute newly unlocked badges to specific `checkin_id`s (skipping `Social & Community Badges`), and upserts `public.user_badges` idempotently on `(user_id, badge_key)`.
- **`badges_2.js` (`src/lib/badges.js`)** — Defines `BADGE_CATEGORIES` and `BADGE_DEFINITIONS` (tiered and standalone badges), `evaluateBadges`, `getBadgeUnlockKey`, and `detectNewBadgeUnlocks`.
- **`brandMatching_2.js` (`src/lib/brandMatching.js`)** — Normalizes brand strings (`normalizeBrandKey`), searches/filters `PACKAGED_BRAND_CATALOG`, and resolves catalog entries to canonical `makers` rows (`resolveCatalogBrandToMaker`), handling `23505` race conditions.
- **`checkinTags_2.js` (`src/lib/checkinTags.js`)** — Loads mutual followers (`loadMutualFollowers`), fetches check-in tags with profile joins (`getCheckInTags`), and diffs/syncs `check_in_tags` (`syncCheckInTags`).
- **`savedCopy.js` (`src/lib/savedCopy.js`)** — Remembers what a screen showed last, so it appears at once while the newest version loads. The Feed (first page of each tab), your profile, who you follow, your Following and Followers lists and the Friends list are saved on the device per member; opened profiles are remembered until the app is closed. Everything is forgotten on log out. Raise the version in `STORAGE_PREFIX` when the shape of saved data changes, such as after editing `CHECK_IN_SELECT`.
- **`imageUtils.js` (`src/lib/imageUtils.js`)** — Shrinks and uploads photos. `uploadScoopPhoto` (Log and Edit) saves each scoop photo at 1080 wide plus a tiny copy for small pictures, named `…-full.jpg` and `…-small.jpg`. Show the tiny one with `getSmallPhotoUrl(photo_url)`, which gives back the photo itself for older photos without a copy. `removeUnusedPhoto(photo_url)` deletes a photo's files once no scoop or profile uses them: call it after anything that deletes a scoop, or replaces or removes a photo. It needs the storage rule "Members can delete their own scoop photos" in Supabase.
- **Movement (`leaveSmoothly.js` in `src/lib/`, and the "Movement" part of `src/index.css`)** — Pop-ups, menus, tabs and buttons move for about a fifth of a second, and not at all when the phone is set to reduce motion. Give every new pop-up's outermost element `ref={leaveSmoothly}` and `dialog-backdrop`, plus `card-space`, which keeps the card clear of the phone's clock and bottom bar, and every new small menu `ref={leaveSmoothly}` and `menu-pop`. A closed pop-up is still removed at once: `leaveSmoothly` plays the closing movement on a copy, so nothing has to wait for it. Give a new tab's content `screen-in`, which must only fade, because moving it would shift the pop-ups that open from inside it. Buttons press in by themselves.
- **`preloadable.jsx` (`src/lib/preloadable.jsx`)** — Like React's `lazy`, but the screen can be fetched early. `App.jsx` fetches every screen once the Feed is showing (`preloadScreens`), so a new separate screen should be added to that list.
- **`followLists.js` (`src/lib/followLists.js`)** — Loads who someone follows and who follows them (`loadFollowLists`), with names and pictures, in one step. `ProfileView` loads both with the profile, uses them for the two numbers, and hands them to `FollowingListModal`, which loads nothing itself, so a tap opens the finished list. Your own are saved on the device.
- **`checkInPlace.js` (`src/lib/checkInPlace.js`)** — `isCheckInAtHome`, `formatStoreAddress`, `SCOOPD_AT_HOME_LABEL` and `HOMEMADE_MAKER_NAME`. Import them from here, not from `LogScoopModal`, or the whole Log form joins the first download.
- **When a scoop was had (`scoopDate.js` in `src/lib/`, `WhenHadPicker.jsx` in `src/components/`)** — Log and Edit have one quiet line ("Today · Change") that opens a day and an optional time, for scoops added later. Edit starts with the day and time the scoop was logged; picking another day clears that time, since it only fits the day it was logged (`changeDay`). They save to `had_on` and `had_time`, in the member's own local time. Both stay empty for a scoop logged on the spot, where `created_at` is the answer. Never show, sort or count a scoop's date from `created_at` directly: use `formatScoopDate`, `compareNewestFirst` and `getScoopDate`. Two things do go by when it was logged: the order of the Feed, so friends see an old scoop when it's added, and which scoop a badge is on (`badgeAttribution.js`), so adding an old scoop doesn't move badges. Without a time, a scoop never counts for the time-of-day badges (`isScoopTimeKnown`). Changing the date in Edit takes the scoop's saved badges off (`takeBadgesOffScoop`), and the next sync puts back the ones still earned. Tested in `tests/scoopDate.test.js`.
- **`fetchAll.js` (`src/lib/fetchAll.js`)** — Loads complete lists from Supabase past its 1,000-rows-per-request limit (`fetchAllRows`), including lists looked up by many ids (`fetchAllByIds`).
- **`flavorBreakdown_2.js` (`src/lib/flavorBreakdown.js`)** — Normalizes styles (`Hard Scoop` -> `Traditional Scoop`), extracts structured flavor entries (`getCheckInFlavorEntries`), and gives cards everything they show about flavors (`getFlavorSummary`: flavors sorted best rated first, combo or rated separately, overall rating). Average or compare scoops with `getOverallRating` or `getAverageRating`, never the saved `rating`, which is rounded to a half. Cards show a scoop's style with `getStyleLabel` ("Various Styles" when its flavors differ; the pop-out then lists each flavor's own style instead); filters, stats and badges count every style with `getCheckInStyles`. Lists of a scoop's flavors are always shown by rating, not in the order entered (`sortFlavorsByRating`).
- **`flavorName.js` (`src/lib/flavorName.js`)** — Title Case for flavor names (`toFlavorTitleCase`), used by both `LogScoopModal` and `EditCheckInModal` when the member leaves the flavor box and again on save. It only adds capitals (`PB&J` and `McConnell's` stay as typed), keeps small words lowercase (`Cookies and Cream`), and leaves the name alone if the member changes it back.
- **`flavorNotes.js` (`src/lib/flavorNotes.js`)** — Suggests tasting notes from flavor names (`suggestTastingNotes`), used by `TastingNotesPicker` in both Log and Edit. The words and their notes are in `src/constants/flavorNotes.js`; add new ones there. Ingredients and flavors take turns, at most `FLAVOR_NOTE_LIMIT` in all, plus Creamy. Names with no known words show `TOP_TASTING_NOTES`. Dairy-Free (`DAIRY_FREE_NOTE`) has its own button and is never suggested or picked automatically, because of allergies.
- **`tastingNotes.js` (`src/lib/tastingNotes.js`)** — Adds a note typed in the "Add your own" box (`addTypedNote`): no blanks, no repeats, and the app's own spelling for notes it knows. Log and Edit use it for the Add button and Enter, and again on Post and Save, so a note still in the box is never lost.
- **`makerMatching_3.js` (`src/lib/makerMatching.js`)** — Fuzzy maker suggestions (`findDidYouMeanMakers`, `getSimilarityScore`), street address parsing (`extractStreetAddress`), coordinate/address deduplication (`isSameMakerLocation`), and branch rollup IDs (`getMakerRollupIds`).
- **`useWalkthrough.js` (`src/lib/useWalkthrough.js`)** — Decides who sees the welcome message and list (only accounts created after `NEW_MEMBER_SINCE`) and remembers what was seen or closed. Saved in the login's Supabase `user_metadata` (`walkthrough_*`), so devices match without a database table, with a copy in `localStorage`.
- **`shareApp.js` (`src/lib/shareApp.js`)** — "Share Scoop'd!" in the settings gear: opens the phone's own share menu with the invite (`APP_INVITE`: a message and the live link), or copies the invite where there is no share menu. The link is inside the text, because sharing it separately can lose the words in Messages. The picture and words friends see with the link are the `og:` lines in `index.html`. The site's address is written in both places.
- **`signUpError.js` (`src/lib/signUpError.js`)** — Turns a failed sign-up into a clear message (`getSignUpErrorMessage`). Supabase hides the reason, so it asks the database function `is_username_taken`, which signed-out visitors may call and which only answers yes or no, before saying a username is taken.
- **`shopSearch.js` (`src/lib/shopSearch.js`)** — The one shop search in Log and Edit (`useShopSearch`): saved shops and map shops in one list, closest first, by a rough area until the exact location arrives. With no area at all, shops from our US list or the map come first (with their saved entry if someone has logged there), then shops people typed in. A shop shows once, never both saved and from the list. From 3 letters, our own US list shows right after a short pause in typing (`onListed`); the map is asked after a longer one, at most one Geoapify credit each and never Overture, and its shops join the ones showing unless they're repeats. Outside the US (`isInUS`, by time zone) our list can't help, so the search waits for the map and adds at most 3 US shops after its results. The Shops tab and the closest shops work the same way (`onFirstShops` in `nearbyShops.js`). "Add new" appears only when the search has finished, because typing in a shop is the last resort; before saving one, `checkDuplicates` looks for it in our US list. Picking a map shop saves it. The list opens only once something is typed (or with the arrow), never from tapping the box. Typing never picks a shop by itself, because chains share a name.
- **`useShopFinder.js` / `ShopResults.jsx` (`src/lib/`, `src/components/`)** — Finding any shop by name outside Log and Edit, on top of `useShopSearch`: the "Find any shop" box in the Shops tab, which opens the shop's page, and the search on the Want to Scoop list. In the Shops tab, typing also narrows the shops on the map and in the list, and results are sorted around the city picked there (`near`), if any. `openShop` in `App.jsx` opens the page of any shop, also one nobody has logged at yet (no `id`). Opening a page never adds the shop to `makers`. In the Shops tab's list, the first tap on a shop selects it, there and on the map, and a tap anywhere on the selected one but its buttons opens its page, so anything added to a row that can be tapped must stop its taps from reaching the row.
- **`shopDirectory.js` (`src/lib/shopDirectory.js`)** — Our own copy of Overture's US shops, in the `shop_directory` table: `findListedShops` (around a point) and `searchListedShops` (by name, likely misspellings only when no real match is close, through the database function `search_shop_directory`). Never load the whole table. `searchPlacesByName` in `parlorSearch.js` joins it with the map, and skips the map when enough listed shops match close by; use that for any search by shop name. The list is cleaned and refreshed monthly by `scripts/shop-list` (see its README). To fix a wrong or missing shop, add it to `corrections.js` there, never only in the database. It is separate from `makers`, so refreshing it never touches scoops. Never delete a `makers` row because a shop closed: its scoops would go too.
- **`ReportModal.jsx` (`src/components/ReportModal.jsx`)** — "Something wrong with this shop?" (`ReportShopLink`: the shop's page, the selected shop in the Shops tab, and the picked shop in Log and Edit) and "Report a bug or idea" in the profile menu. Saves to `reports`. A report never changes a shop: check it first, then add it to `scripts/shop-list/corrections.js`.
- **Shops and brands** — On screen, the word is always "shop", and "brand" only for store-bought pints; never "parlor" or "maker". (The code, the `makers.type` values and `parlor_takehome` keep their names.) Nobody is asked for the kind: adding from Log or Edit makes a shop (`'parlor'`), or a brand (`'packaged_brand'`) under At home, with a link in `NewMakerForm` to switch. Every shop can be picked under At home, where brands are listed first and a shop's pint counts as "From a shop"; tapping "Grocery store" then switches to the shop's brand (`getBrandOfShop`), so a store-bought pint never counts in a shop's rating. "Which shop?" is asked only for a brand's pint, as a small search (`SourceShopSearch`), never a dropdown of every shop.
- **Closest shops in Log (`ClosestShops` in `ScoopModalShared.jsx`, `loadNearbyQuietly` in `useNearbyParlors.js`)** — When Log a Scoop opens without a shop and location is already shared, the three closest shops show as buttons in place of "Find near me". This search never makes the phone ask for location and never uses Overture. Edit doesn't have it, since the scoop already has a shop. Adding a new shop starts from the end of the search results in both.
- **Chains (`src/constants/shopChains.js`, `shopChains.js` and `chainShops.js` in `src/lib/`)** — On a chain's shop, `ParlorDetailModal` has a switch between that shop and the whole chain, with a Shops tab (`ChainShops.jsx`) in place of Info: store-bought first, then every shop we know of, also ones nobody has logged at (loaded from `shop_directory` only when the tab opens, and never added to `makers`), closest first by `useMyArea.js` (also used by Want to Scoop; it never asks for location). The owner's rule: never group shops unless we're sure, so never by name alone (unrelated shops share names like "The Corner Creamery", and Mitchell's in San Francisco isn't the Ohio chain). A shop is in a chain only when its listing in `shop_directory` has that `chain`. For the chains in `SHOP_CHAINS`, which are checked by hand, the monthly update sets it when the name and the listing's website both match (`findListedChain`), and those shops are downloaded and kept even when Overture files them as something else, like Culver's as a burger place (`servesMeals`). Other chains it makes by itself with strict rules (`scripts/shop-list/find-chains.js`), saved as `website|name` (`parseFoundChain`); `NOT_CHAINS` in `corrections.js` blocks wrong ones. Shops outside the US go in `CHECKED_SHOPS`. Store-bought pints count for chains with `soldInStores`. If anything is unclear or the database doesn't answer, the shop stays on its own. Tested in `tests/shopChains.test.js`. Badges don't use chains.
- **`useBranchCheck.js` / `chainBranches.js` (`src/lib/`)** — The "Is this the right shop?" check (`BranchNotice` in `ScoopModalShared.jsx`), used by both Log and Edit for every shop with a spot on the map, chain or not. Over a mile away, it says how far the shop is. If another branch of the same chain, saved or on the map, is within 25 miles and at least twice as close, it offers to switch. It never blocks saving, since people also log scoops later. Edit checks only a newly picked shop.
- **`distanceUnits.js` (`src/lib/distanceUnits.js`)** — The one place that writes distances (`formatDistance`) and sets the Shops tab radius choices: feet and miles in the US and UK, meters and kilometers elsewhere, by the phone's time zone. Also has `isInUS`. Never write a unit by hand in a screen.
- **`myLocation.js` (`src/lib/myLocation.js`)** — The person's position, kept only while the app is open, plus the rough area (to about a mile, `getLastArea`) saved on the device until log out, never in the database. Shop search sorts by that area, or by the newest scoop's shop (`getLastScoopArea`), until the exact position arrives, and shows distances only for the exact one. `getCoordsWithoutAsking` never makes the phone ask for permission; use it for anything the person didn't tap a location button for. Call `rememberMyLocation` wherever a new screen reads the position itself.
- **`shopMaps.js` (`src/lib/shopMaps.js`)** — Directions to a shop, and "See on Maps" (the shop's page in the map app, with its rating and photos), in Google Maps, Apple Maps (Apple devices only) or Waze (directions only; its "See on Maps" opens Google Maps). A website can't see which map app a phone uses, so `MapAppPicker.jsx` asks once and the answer stays on the device. It can be changed under the buttons, or with Map app in the settings gear. `ShopMapLinks.jsx` draws both buttons, for the selected shop in the Shops tab and on the shop's page (Info tab, plus Directions alone near the top with `directionsOnly`); the pins in the Shops tab have the same links. Always open these as real links (`<a target="_blank">`), because phones only hand those over to the app. Directions use the address only when it includes the state, and otherwise the exact spot, so nobody is sent to the wrong town.
- **`iceCreamBrands.js` (`src/constants/iceCreamBrands.js`)** — Static `PACKAGED_BRAND_CATALOG` with aliases and maker types (`packaged_brand`, `both`) used for brand search and resolution.

---

## 4. Other Known Files in the Repository
- **Config & PWA:** `index.html`, `public/logo.svg`, `public/apple-touch-icon.png`, `public/logo-192.png`, `public/logo-512.png`, `public/manifest.webmanifest`, `public/sw.js`, `vercel.json`, `.github/workflows/keep-alive.yml`, `.github/workflows/update-shop-list.yml`, `.github/workflows/tests.yml`, `.github/workflows/privacy-tests.yml`, `.github/workflows/robot-check.yml`, `vitest.config.js`, `vitest.privacy.config.js`, `playwright.config.js`, `scripts/privacy/`, `scripts/shop-list/`.
- **Constants & Client:** `src/constants/iceCreamOptions.js` (`ICE_CREAM_STYLES`, `VESSELS`, `MILKSHAKE`, `DAIRY_FREE_NOTE`, `DEFAULT_TASTING_NOTES`), `src/lib/supabase.js`, `src/lib/parlorSearch.js`, `src/lib/iceCreamFilter.js`, `src/lib/placeCache.js`, `src/lib/geoDistance.js`.
- **Views & Modals:** `src/components/ParlorDetailModal.jsx` (`z-[1200]`), `src/components/FollowingListModal.jsx`, `src/components/FriendsView.jsx`, `src/components/NotificationsMenu.jsx`, `src/components/NearbyParlorsView.jsx`.

- **Tests:** `tests/` has one file per subject: badges, ratings, telling shops apart, flavor names, odd and plain flavors, tasting notes, milkshakes, the Want to Scoop list, when a scoop was had, holidays, Home Screen directions, sharing the app, the pull-to-refresh feel, the ice cream shop filter, and the names the US shop list keeps. `npm test` runs them all in a few seconds, and GitHub runs them for every pull request (`.github/workflows/tests.yml`). They use made-up data (`tests/makeScoop.js`) and never reach the database.
  - Run `npm test` before opening a pull request. When you change one of these rules, or add a badge, change or add its test too. A new badge that counts something goes in `COUNTING_BADGES` in `tests/badges.test.js`.
  - If a test fails, find out whether the app or the test is wrong. Never change a test only to make it pass.
  - These don't open any screens. The robot check below does.
- **Privacy tests:** `tests/privacy/` logs in to the practice database as three made-up members (`privacy_ava`, `privacy_ben`, `privacy_cleo`) who try to do what they shouldn't, such as editing each other's scoops or reading reports. GitHub runs them for every pull request and every other day (`.github/workflows/privacy-tests.yml`). On a computer, put `PRACTICE_KEY` and `PRACTICE_TESTER_PASSWORD` in `.env.privacy` (never committed) and run `npm run test:privacy`. They can't reach the live database.
  - "Practice database is awake" failing, with the privacy tests skipped, is not a privacy problem: nothing was checked, usually because Supabase paused the practice database.
  - The rules live in Supabase, not in this repository. Change them on practice first, run the privacy tests, then make the same change on live after the user says yes. Then run `scripts/privacy/fingerprint.sql` on both: the same code means live has the rules that were tested.
  - A new table, database function or kind of photo needs its own privacy test, and a new table goes in the "Without logging in" list. Check that the owner can do it as well as that others can't, and look at what is saved, because a blocked change often gives no error.
  - This repository is public: never describe an unfixed weakness here or in a pull request.
- **Robot check:** `tests/robot/` opens the app in a real browser at phone size, logs in to the practice database as the made-up member `robot_rae`, and does four things: logs, edits (its date too) and deletes a scoop; opens and closes a shop's page; saves a shop to Want to Scoop, logs a scoop there and sees it come off the list; and looks up shops by name in the Shops tab. It does all of it twice: as an Android phone in Chrome's engine, and as an iPhone in Safari's engine, which every browser on a US iPhone uses. GitHub runs it for every pull request (`.github/workflows/robot-check.yml`), and again on `main` only if the files differ from the ones that passed, such as when another change went live in between. On a computer, set up `.env.privacy` as for the privacy tests, run `npx playwright install chromium webkit` once, then `npm run test:robot` (add `-- --project=iPhone` or `-- --project=Android` for one of them). Don't run it on a computer while GitHub is running it, since both use the same member.
  - It finds buttons by their words and labels. If you change the words on a screen it uses, update `tests/robot/` in the same pull request.
  - Use `tap` for buttons that must be on the screen without scrolling, such as Save and Close.
  - It can't reach the live database or the map services (`playwright.config.js`, `tests/robot/robot.js`). "Robot Test Shop" stays on practice for it.
  - The step "Practice database is awake" failing means nothing was checked, not that the app is broken. When the robot itself fails, its run on GitHub has a picture of the screen under "robot-pictures".
  - It covers only those three things, and it isn't a real iPhone: the Home Screen version, the keyboard, the space around the clock and home bar, and notifications aren't checked. Still try screen changes on a phone.

---

## 5. Known Limitations, Edge Cases & Guardrails
- **Versioned file naming in handoffs:** Core files in these batches use suffixes (`_2`, `_3`, `_4`) reflecting recent iterations; verify target import paths in `src/` before editing.
- **Social badge attribution gap:** `Social & Community Badges` are intentionally excluded from `computeCheckInBadgeMap` and `ScoopCard` check-in attribution; do not expect per-check-in social badge tags.
- **Client-side local time & offline/cache state:** Time-based secret badges (`Late Night Craving`, `Morning Brain Freeze`, `Lunch Dessert`, `Weekend Indulgence`) use browser local time, or the time the member picked, and badge unlock history relies on `localStorage` alongside `user_badges`.
- **Supabase 1,000-row limit:** A single request returns at most 1,000 rows, with no error when rows are left out. Load any list that can grow (check-ins, makers, reactions, comments, follows, profiles) with `fetchAllRows` / `fetchAllByIds`, sorted by something unique, and never pass a long list of ids straight to `.in()`, because the request address gets too long and fails.
- **External geocoding/OSM variance:** Overpass/Nominatim/Geoapify responses vary in address formatting; preserve `AbortController`, parallel mirror racing, saved lookups, and strict `1 mi` / `2 mi` radius filtering in `NearbyParlorsView`.
- **Free map limits:** Geoapify is the main service (3,000 credits a day). Overture's free plan is 100 lookups a month (cut off at 200), so `searchNearbyParlors` asks it only when the other maps find fewer than 3 shops and our US list has none there, and saves its answer for 30 days. It asks for ice cream and dessert categories by name (`OVERTURE_CATEGORIES`): all of `food_and_drink` fills the 100 results before reaching every ice cream shop. Typing in the Shops tab filter box, changing the radius and pulling to refresh must not trigger a lookup when the area is already saved.
- **What counts as an ice cream shop:** Change the rules only in `src/lib/iceCreamFilter.js`. A place needs a frozen treat label from the map or a clear name; words like "parlour" or "scoop" alone are not proof. Raise the version in `placeCache.js` when the rules change, so shops saved under the old rules are dropped.
- **Keeping it fast:** Show what is already known first and load the rest behind it. Ask for things at the same time instead of one after another, load photos in lists with `loading="lazy"`, and upload photos with `PHOTO_CACHE_SECONDS` and a new file name each time, because phones keep them for a year. Past Scoops draws 30 cards at a time (`PAST_SCOOPS_STEP`). `vercel.json` lets phones keep everything in `/assets/`, whose names change with each build; nothing else should get that rule.
- **Saved login at open:** `App.jsx` opens with the login saved on the device (`readStoredSession`) before Supabase confirms it. Supabase still checks it before sending data, and an ended login goes to the login screen.
- **Schema-first changes & security:** Apply DB columns, RPCs, or RLS policies in Supabase before pushing frontend changes; never hardcode secrets or commit `.env` files; always run `npm run build` before pushing to `main`.
- **Phone edges:** `index.html` uses `viewport-fit=cover`, so pages reach the edges of the screen. Anything fixed to the top or bottom (bars, bottom sheets) needs `env(safe-area-inset-*)` padding to stay clear of the iPhone home bar and Android gesture bar.
- **Shared form and sheet styles:** use the classes in `src/index.css` (`field`, `field-label`, `chip` with `chip-on`, `btn-primary`, `btn-soft`, `btn-text`, `sheet-title`, `sheet-close`, `notice`, `notice-error`, `notice-success`) instead of styling each form by hand. Text boxes stay at 16px, because iPhones zoom in on smaller ones.
- **App colors:** `src/index.css` defines the app's own colors (`ink`, `muted`, `cream`, `line`, `blush`, `berry`). Use them, with white cards and no outlines, for new screens.
- **Try it locally before publishing:** Pushing or merging to `main` publishes the live site. Work on a separate branch, let the user try the change on localhost, and only push or merge to `main` after they say yes.
- **Never hardcode secrets:** Always read `import.meta.env.VITE_SUPABASE_URL` and `import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY` (and optional `import.meta.env.VITE_CARTO_API_KEY`). Never commit `.env` files or API keys.

Old version of AGENTS.md (Dated Dec 14, 2026) below. Use the below to add context to yourself only.

# Scoop'd! — Project Guide for AI Assistants

## Pre-Edit Browser Check (Always Prompt First)
Before starting any edits or making code changes, **always prompt the user to open these three tabs/windows in their browser**:
1. **Supabase** (SQL Editor, Table Editor, Auth/RLS)
2. **Vercel** (Project deployments & logs)
3. **GitHub** (Repository branches, commits & PRs)

---

## Overview
Scoop'd! is a mobile-first Progressive Web App (PWA) deployed on Vercel (`https://scoopd-mu.vercel.app/`) for logging, rating, and discovering ice cream scoops, parlors, and pints with friends. It supports multi-flavor check-ins (both individual rated scoops and combo scoops), required Style and Vessel fields, exact fractional rating precision, `Dec 14, 2026` date stamps on check-ins, parlor-level detail views with interactive maps, tiered award badges, and social interactions (following, reactions, comments, notifications, and user profiles).

## Tech Stack
- **Frontend:** React + Vite + Tailwind CSS (v4) + `lucide-react` icons
- **Backend / Auth / DB:** Supabase (`@supabase/supabase-js`, email auth/recovery sent through custom SMTP from a Gmail account, no custom domain, so reset emails often land in spam, PostgreSQL with `JSONB` columns such as `flavor_breakdown`)
- **Maps & Parlor Search:** Leaflet + CARTO basemap tiles (`VITE_CARTO_API_KEY` optional) + Geoapify primary geocoding with automatic fallback providers (OpenStreetMap / Overpass API / Nominatim)
- **Hosting & CI:** Vercel (auto-deploys from `main`) + GitHub Actions (Supabase free-tier keep-alive cron)

## Starting Localhost & Local Commands
To run the app locally in your terminal:
1. Open your terminal in the project root directory.
2. Install dependencies (if needed):
   ```bash
   npm install

```

3. Start the Vite localhost dev server:
```bash
npm run dev

```


By default, Vite serves the app at `http://localhost:5173` (or the next available port printed in the terminal).
4. Verify the production build before pushing:
```bash
npm run build

```



## Pushing Updates to Git

Pushing or merging to `main` publishes the live site, so try every change on localhost first (see above). Save work to a separate branch, and only publish once the user has tried it and said yes.

* Start a separate branch before making changes (pick a short name for the change):
```bash
git checkout -b your-branch-name

```


* Stage all source and `App.jsx` files, commit, and push to your branch (this does not change the live site):
```bash
git add 'src/**/*.jsx' 'src/**/*.js' src/App.jsx && git commit -m "Update Scoop'd components and parlor detail view" && git push -u origin HEAD

```


* Stage all modified/tracked files (including `AGENTS.md` or config files if updated), commit with a custom message, and push to your branch:
```bash
git add -A && git commit -m "Your commit message here" && git push -u origin HEAD

```


* Check changed files first before staging:
```bash
git status -s

```


* Publish to the live site, only after the user has tried the change locally and said yes: open a pull request from the branch on GitHub and merge it into `main`.



## Key Repository Structure

* `index.html` — Entry HTML with PWA meta tags, `manifest.webmanifest` link, and `/apple-touch-icon.png`
* `public/logo.svg` — The app logo, a white scoop on pink: the browser tab, top bar, login, loading and welcome screens. The other logo files are the same drawing, so change them all together
* `public/apple-touch-icon.png` — The logo for the iPhone Home Screen (square; the phone rounds the corners)
* `public/logo-192.png`, `public/logo-512.png` — The logo for Android, listed in the manifest. Android and browser tabs notice a new logo only when the file names change, so give a new logo new names
* `public/manifest.webmanifest` — Web app manifest (`standalone` mode, pink theme). iPhones only allow notifications in `standalone` mode, so keep it
* `public/sw.js` — Service worker, only for phone notifications: shows them and opens the right scoop or profile on tap. It saves nothing offline. It uses `/logo-192.png`, so a renamed logo needs changing here too
* `vercel.json` — SPA fallback rewrite (everything except `/assets/` goes to `/index.html`) so client routes never 404 on refresh, and the rule that lets phones keep `/assets/` files
* `.github/workflows/keep-alive.yml` — Scheduled workflow (every 3 days) pinging Supabase REST API using repo secrets so the free-tier database stays active
* `src/lib/supabase.js` — Initialized Supabase client (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`)
* `src/lib/flavorBreakdown.js` — Helper utilities for expanding and normalizing check-in flavor entries (`getCheckInFlavorEntries`), supporting `'individual'` and `'combo'` breakdown modes
* `src/lib/parlorSearch.js` — Location geocoding (`geocodeLocationQuery`, Geoapify primary with automatic fallbacks) and nearby shop search (`searchNearbyParlors`)
* `src/lib/nearbyShops.js` — `findNearbyShops`, the list shown in the Shops tab and Add New: map shops plus parlors members have logged (from `makers`, no map lookup), with repeats joined. Logged parlors skip the ice cream filter. Each shop has `scooperCount`, the number of members (not only friends) who logged there, shown as "3 people scoop'd here" with no names or ratings. The app's word is "scoop'd", never "scooped"
* `.github/workflows/update-shop-list.yml` — Monthly refresh of the US shop list (`shop_directory`), using `scripts/shop-list`
* `src/constants/mapCredits.js` — The credits every map shows (OpenStreetMap, CARTO, Geoapify, Overture). The free plans require them, so keep them on any new map
* `src/lib/iceCreamFilter.js` — The one place that decides what counts as an ice cream shop (`isIceCreamShop`), used by the Shops tab and Add New
* `src/lib/placeCache.js` — Saves map lookups on the device so the free limits last
* `src/lib/badges.js` — Badge evaluation (`evaluateBadges`), categories, unlock keys (`getBadgeUnlockKey`), and which badges to suggest next (`getBadgesWithinReach`; `canSuggest` keeps one out). Badges are saved in `user_badges` by id and level, so don't rename an id or add a level below one members have earned
* `src/lib/holidays.js` — The holiday badges and which days count, including ones that move each year
* `src/lib/birthday.js` — The optional birthday (month and day, no year), saved as `birthday` in the login's Supabase `user_metadata`, which other members can't read. So the birthday badge is only worked out for your own account; pass `birthday` wherever badges are evaluated. `saveBirthday` takes the saved badge off the old scoop when the day changes. Picked on the sign-up form (`App.jsx`, saved with the new account), in `ProfileHeaderCard` or in `AddBirthday` (Award Badges), all with `BirthdayPicker`
* `src/lib/flavorKinds.js` — Which flavor names count as plain vanilla or odd, for badges
* `src/App.jsx` — Auth flow, main 4-tab shell (`feed` | `nearby` | `friends` | `profile`), paginated feed loading (`FEED_PAGE_SIZE = 25`), feed filtering (`all` vs `following`), top-bar notifications, the single-scoop pop-out opened from a notification, and modals/views (`LogScoopModal`, `EditCheckInModal`, `FriendsView`, `ProfileView`, `NearbyParlorsView`, `ParlorDetailModal`)
* `src/components/ScoopCard.jsx` — Feed card displaying check-in details, `Dec 14, 2026` date stamps, individual/combo flavor pills, exact/average ratings, reactions (`Scoop!`), comments, edit/delete controls, and click-to-open parlor detail view (stopping propagation on interactive buttons/links/inputs)
* `src/components/ParlorDetailModal.jsx` — A shop's page, opened from a check-in card or shop link (`z-[1200]`). Fetches the shop and all its check-ins via `flavors.maker_id`, and resolves its place with fallbacks (`makers.lat/lng` -> `check_ins.checkin_lat/lng` -> geocoding + persisting to `makers`). From the top: photos, name and city (tapping the city opens the map on Info), average / scoops / by you, Directions and Want to Scoop, then three tabs, with "Log a scoop here" always in view. Flavors sorts by `top` rated, `popular` or `recent`, and tapping one opens Scoops with only that flavor. Scoops has `Dec 14, 2026` dates and exact averages; tapping one opens the same pop-out as the Feed on top of the shop's page (`handleOpenShopScoop` in `App.jsx`), so closing it returns to the same place. Info is left out for brands, homemade and At home scoops, which have no place to show. `refreshKey` reloads only the scoops
* `src/components/ShopPhotos.jsx` — The photos at the top of a shop's page, newest first: swipe (arrows with a mouse), and tap one to open its scoop. Most shops have one photo or none, so it has to look right with both; with none it draws a cone with the shop's best three flavors
* `src/components/ShopLocation.jsx` — The Info tab: full address, Leaflet map, "My location" and "Center" (back to the shop), and map links. The map loads only when the tab is opened
* `src/components/LogScoopModal.jsx` — Modal for logging a new scoop check-in with required **Style** and **Vessel** fields; accepts `initialMakerName` and `selectedParlor`
* `src/components/EditCheckInModal.jsx` — Modal for editing/deleting an existing scoop check-in with required **Style** and **Vessel** fields
* `src/components/FollowingListModal.jsx` — Modal displaying a scooper's following/followers list with follow/follow-back toggles and profile selection
* `src/components/FriendsView.jsx` — The Friends page: search and follow/unfollow other scoopers. Two filters, Following (with a count) and Everyone (no count, Zoe's choice). It opens on Following, or on Everyone for a member who follows nobody but the creator. Someone unfollowed in Following stays listed until the filter is switched, in case it was a slip
* `src/components/NotificationsMenu.jsx` — Top-bar notifications dropdown. Loads the newest 100 each of follows, reactions, comments, tags (`check_in_tags` rows naming you, from Log or Edit), mentions in a scoop's own comment (`check_in_mentions`) and tags in comments (`comment_tags`), plus badge history. Being tagged and mentioned in the same scoop shows once. A comment that tags you on your own scoop shows once, as a comment; the unread number covers all of them (`99+` max). Reloads on open, on pull-to-refresh, on returning to the app, and every minute while visible (no Supabase Realtime). Clear and Mark read store a point in time for social items and ids for badges, in `localStorage` and in `public.notification_marks` so devices match. If that table can't be reached, the device's own memory is used
* `src/lib/notificationMarks.js` — Loads and saves `public.notification_marks` (read/cleared marks and badge notifications; private to each member). A database trigger keeps the latest times, so a device that is behind can't undo another
* `src/lib/phoneNotifications.js`, `src/lib/usePhoneNotifications.js` — Notifications that arrive while the app is closed, turned on per device from the bell, the settings gear, or `NotificationPrompt.jsx`, which asks once per device when the app opens (never in the same visit as the new-member welcome). Phones only allow asking after a tap, so never call `turnOn` by itself. iPhones need the Home Screen version. Logging out stops them on that device until the next login
* `scripts/push/` and `supabase/functions/send-push/` — The sending side. Database triggers on `comments`, `comment_tags`, `check_in_tags`, `check_in_mentions`, `follows` and `reactions` call the function, which sends to every row the member has in `public.push_subscriptions`. A repeated follow or Scoop! sends at most once a day. Badges don't send one. Each member's choice of types is in `public.push_preferences` and covers all their devices; to add a type, add its column, the check in `send_push_notification()` and a line in `NOTIFICATION_TYPES`. Keys live in the Supabase Vault, never in this public repository. The bell and phone notifications both show the display name, or the @username if there is none. If you change the bell's wording, change `scripts/push/setup.sql` too
* `src/components/ProfileHeaderCard.jsx` — Profile header card with bio, `Go-to:` order, the counts row passed in by `ProfileView`, avatar upload, and follow/edit controls
* `src/components/ProfilePicture.jsx` — The round picture in `ProfileHeaderCard`. Tapping it, on anyone's profile, shows the whole picture larger in a `CardDialog`. Not while editing, and not when there is only an initial
* `src/components/BadgesSection.jsx` — Tiered and unlocked award badges section with single-line unlocked counter pill, category filter pills, and unseen badge indicators. On your own profile it also lists the badges you are closest to (`getBadgesWithinReach`) and shows unearned `Secret Scoops` as `???` when that category is picked
* `src/components/ProfileView.jsx` — User stats, profile settings, Scoop'd Stack (expanding multi-flavor check-ins into individual entries), award badges, and filterable/sortable past scoops history with dates
* `src/components/NearbyParlorsView.jsx` — Leaflet map + nearby ice cream parlor discovery using strict search radii, `1 mi` / `2 mi` or `1.5 km` / `3 km`

## Supabase Data Model (Core Tables & Joins)

* `profiles` — User profiles (`id`, `username`, `display_name`, `bio`, `go_to_order`, `avatar_url`, `want_to_scoop_public`)
* `follows` — Social graph (`follower_id`, `following_id`). Every new account starts out following @talen, the app's creator, and can unfollow like anyone else. The sign-up function `handle_new_user()` does it (`scripts/auto-follow/setup.sql`), with the same id as `src/constants/creator.js`
* `shop_directory` — The downloaded US shop list (`id`, `name`, `category`, `street`, `city`, `state`, `lat`, `lng`, `search_text`). Members can read it; only the monthly update can change it. Not in the backups
* `makers` — Parlors and brands (`id`, `name`, `type` such as `'parlor'` or `'packaged_brand'`, `address`, `city`, `country`, `lat`, `lng`)
* `flavors` — Flavors tied to a maker (`id`, `name`, `base_style`, `maker_id`)
* `check_ins` — User scoop logs/ratings linked to `profiles` and `flavors`, including `rating`, `vessel`, `comment`, `photo_url`, `tasting_notes`, `flavor_breakdown` (`JSONB` with `mode` and `items`), `location_label`, `checkin_lat`, `checkin_lng`, `created_at` (when it was logged), and `had_on` and `had_time` (when it was had, if that's different). Queries filtering by parlor use `flavors!inner` with `.eq('flavors.maker_id', resolvedMakerId)`
* `want_to_scoop` — Each member's Want to Scoop list (`user_id`, `maker_id` if someone had logged there, the shop's own details, `flavor_name` or empty for the shop itself, `from_user_id`). Only the owner can read it, unless `profiles.want_to_scoop_public` is true
* `reports` — What members report (`kind`, `note`, `shop_name`, `shop_address`, `user_id`, `is_done`). Members can send reports, never read them; the private `scoopd-backups` repository looks for new ones every hour and opens an issue for each, which emails the owner
* `reactions` & `comments` — Social interactions on `check_ins` (`checkin_id`, `user_id`, etc.)
* `check_in_mentions` — Who a scoop's own comment mentions (`checkin_id`, `tagged_user_id`, `username` as written). Only the database changes them, when the scoop is saved or its comment edited. Like `comment_tags`, keep `id` as its key
* `comment_tags` — Who a comment tags (`comment_id`, `tagged_user_id`, `username` as written). Only the database adds them, when a comment is saved. Keep `id` as its key: with the two ids as the key, Supabase finds two ways from a comment to a profile and the Feed stops loading

## Rating, Date & Formatting Conventions

* **Never prematurely round multi-flavor or aggregate averages:** When a check-in has `flavor_breakdown?.mode === 'individual'` with multiple entries, compute the exact mean directly from the entry ratings rather than relying solely on a potentially rounded stored `check_ins.rating` (e.g., `4.5` and `4.0` -> `4.25`, displayed as `Avg 4.25 / 5.0`).
* **Decimal formatting:** Preserve hundredths when present (`Math.round(roundedTwo * 100) % 10 !== 0` -> `.toFixed(2)`), and show one decimal place otherwise (`.toFixed(1)`), so `4.25` stays `4.25`, `4.5` shows `4.5`, and `4.0` shows `4.0`.
* **Date stamp formatting:** Display check-in dates with `formatScoopDate(checkIn)` in `Dec 14, 2026` format (`month: 'short', day: 'numeric', year: 'numeric'`, `'en-US'`) without timestamps, keeping the date when a check-in is edited, unless the member changes it.

## UI & Card Layout Conventions

* **Card layout in `ScoopCard`:** Keep flavor names on their own full-width lines below the author and parlor, so long names are not squeezed beside a rating or a button.
* **Event propagation guard:** When making a card clickable to open `ParlorDetailModal`, ignore clicks originating inside interactive descendants (`button, a, input, textarea, select, form`) and call `e.stopPropagation()` on inline action buttons/links so profile navigation, reactions, comments, edits, and deletes never trigger unintended modal opens.
* **Narrow mobile layout:** Keep full-width containers for long text fields like `Go-to:` order in `ProfileHeaderCard` and keep badge count pills (`whitespace-nowrap shrink-0`) on a single line in `BadgesSection`.

## Architecture Guardrails & Conventions

1. **Never hardcode secrets:** Always read `import.meta.env.VITE_SUPABASE_URL` and `import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY` (and optional `import.meta.env.VITE_CARTO_API_KEY`). Never commit `.env` files or API keys.
2. **Preserve `NearbyParlorsView` performance patterns:** Keep `AbortController` request cancellation, parallel Overpass mirror racing (`Promise.any`), generous client timeouts, saved lookups (`placeCache.js`), strict `1 mi` and `2 mi` radius filters, and local `useMemo` merging of Supabase `makers` with OSM results.
3. **Database changes come first:** Any new columns, views, or Row-Level Security (RLS) policies must be applied in the Supabase SQL Editor *before* pushing frontend code that queries them.
4. **Mobile-first PWA UI:** Keep layouts constrained cleanly (`max-w-lg mx-auto`), maintain bottom tab navigation clearance (`pb-24`), and preserve the pink/amber color palette (`pink-500`/`600`, `amber-50`).
5. **Deployment workflow:** Pushing to `main` automatically triggers a Vercel production build. For `.jsx`/`.css` edits, run `npm run build` locally first to catch syntax or bundling issues, and get the user's yes after they have tried the change locally.