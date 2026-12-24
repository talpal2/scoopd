// Shops Overture gets wrong, put right by hand. The monthly update applies these
// each time, so a mistake doesn't come back. Check a shop's own website or a second
// source first, and say what was wrong.

/** Listings to leave out: renamed, closed or at the wrong address. */
export const WRONG_LISTINGS = [
  // Renamed Lana's in 2020 (lanasoakland.com/about-us)
  { name: 'Cookiebar Creamery', street: '517 8th St', city: 'Oakland', state: 'CA' },
  // The shop is on Webster Street
  { name: 'Cookiebar', street: '1205 Park St', city: 'Alameda', state: 'CA' },
  // Closed (a member, and Yelp)
  { name: 'Tutti Frutti', street: '388 9th St', city: 'Oakland', state: 'CA' },
  // Closed by November 2022 (Berkeleyside), now Happy Lemon
  { name: 'Tutti Frutti', street: '4214 Piedmont Ave', city: 'Oakland', state: 'CA' },
  // Closed in September 2022 (Berkeleyside), now Bad Walter's
  { name: 'Smitten Ice Cream', street: '5800 College Ave', city: 'Oakland', state: 'CA' },
  // Closed in 2017 (Palo Alto Online)
  { name: 'Smitten Ice Cream', street: '4800 El Camino Real', city: 'Los Altos', state: 'CA' },
  // Closed in 2020 (Oaklandside), now Mr. Dewie's
  { name: 'Lush Gelato', street: '4184 Piedmont Ave', city: 'Oakland', state: 'CA' },
  // Closed (Time Out), now Hot Cookie
  { name: 'Lush Gelato', street: '1817 Polk St', city: 'San Francisco', state: 'CA' },
  // Closed (Time Out)
  { name: 'Coletta Gelato', street: '685 Harrison St', city: 'San Francisco', state: 'CA' },
  // Closed (MapQuest)
  { name: 'Milkbomb', street: '2079 University Ave', city: 'Berkeley', state: 'CA' },
  // Closed in July 2019 (KCBS), now Boba Guys
  { name: "Dreyer's Grand Ice Cream Parlor", street: '5925 College Ave', city: 'Oakland', state: 'CA' },
  // Now Sweet Action (Westword)
  { name: 'Frozen Matter', street: '530 E 19th Ave', city: 'Denver', state: 'CO' },
  // Closed, now Playa Bowls (Store Reporter)
  { name: 'Sprinkles', street: '10148 River Rd', city: 'Potomac', state: 'MD' },
  // Now a poke restaurant (Santa Fe Reporter)
  { name: 'La Lecheria Downtown', street: '101 W Marcy St', city: 'Santa Fe', state: 'NM' },
  // Sold in 2023, now Island Cool (Bainbridge Review)
  { name: 'Mora Iced Creamery', street: '18801 Front St NE', city: 'Poulsbo', state: 'WA' },
  // Closed, now sweetFrog (MapQuest, QSR)
  { name: 'U-Swirl Frozen Yogurt', street: '2870 Northtowne Ln', city: 'Reno', state: 'NV' },
  // Now RC Tacos (Travel Wisconsin)
  { name: 'Dairy Queen Grill & Chill', street: '2320 US Hwy 14 E', city: 'Richland Center', state: 'WI' },
]

/** Chains with no shops left. Every shop whose name starts with one is left out. */
export const CLOSED_CHAINS = [
  // Went out of business in April 2020 (abc7news.com, sonomamag.com)
  'Three Twins',
]

/**
 * Shops to put in, even when Overture doesn't call them ice cream shops. Give each
 * its own `id`, and never change it.
 */
export const ADDED_SHOPS = [
  {
    id: 'scoopd-lanas-oakland',
    name: "Lana's",
    category: 'ice_cream_shop',
    street: '517 8th St',
    city: 'Oakland',
    state: 'CA',
    lat: 37.80076,
    lng: -122.27557,
  },
  {
    id: 'scoopd-cookiebar-alameda',
    name: 'Cookiebar Scoop Shop',
    category: 'ice_cream_shop',
    street: '1608 Webster St',
    city: 'Alameda',
    state: 'CA',
    lat: 37.77552,
    lng: -122.27657,
  },
  {
    id: 'scoopd-annies-berkeley',
    name: "Annie's Ice Cream Gelato",
    category: 'ice_cream_shop',
    street: '2079 University Ave',
    city: 'Berkeley',
    state: 'CA',
    lat: 37.87226,
    lng: -122.26889,
  },
  {
    id: 'scoopd-sweetfrog-reno',
    name: 'sweetFrog',
    category: 'frozen_yogurt_shop',
    street: '2870 Northtowne Ln',
    city: 'Reno',
    state: 'NV',
    lat: 39.55575,
    lng: -119.78183,
  },
]
