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
  // Closed, or under a new name, according to Yelp or MapQuest in December 2026
  { name: 'Tango Gelato', street: '2015 Fillmore St', city: 'San Francisco', state: 'CA' },
  { name: 'Jubili Frozen Yogurt & Cereal', street: '1515 Fillmore St', city: 'San Francisco', state: 'CA' },
  { name: 'Cultivé Frozen Yogurt', street: '1998 Union St', city: 'San Francisco', state: 'CA' },
  { name: 'Honey Creme', street: '839 Irving St', city: 'San Francisco', state: 'CA' },
  { name: 'Smitten Ice Cream', street: '2404 California St', city: 'San Francisco', state: 'CA' },
  { name: 'Smitten Ice Cream', street: '2268 Chestnut St', city: 'San Francisco', state: 'CA' },
  { name: 'RockIt Swirl', street: '2810 Diamond St', city: 'San Francisco', state: 'CA' },
  { name: 'The Creamery', street: '685 4th St', city: 'San Francisco', state: 'CA' },
  { name: 'Yoppi Frozen Yogurt on Polk St (Nob Hill)', street: '2125 Polk St', city: 'San Francisco', state: 'CA' },
  { name: 'Yoppi Frozen Yogurt Redwood City', street: '851 Middlefield Rd', city: 'Redwood City', state: 'CA' },
  { name: 'Freezing Point', street: '349 7th St', city: 'Oakland', state: 'CA' },
  { name: "Tara's Organic Ice Cream", street: '4731 Telegraph Ave', city: 'Oakland', state: 'CA' },
  { name: 'Cookie Dough Parlor', street: '1418 Pinole Valley Rd', city: 'Pinole', state: 'CA' },
  { name: 'Xenias Gelato', street: '27548 Tampa Ave', city: 'Hayward', state: 'CA' },
  { name: 'CREAM of Palo Alto', street: '440 University Ave', city: 'Palo Alto', state: 'CA' },
  { name: 'Creamistry', street: '164 University Ave', city: 'Palo Alto', state: 'CA' },
  { name: 'Double Rainbow Gourmet Ice Cream & Dessert Cafe', street: '135 Castro St', city: 'Mountain View', state: 'CA' },
  { name: 'Nubi Yogurt', street: '2015 Chess Dr', city: 'San Mateo', state: 'CA' },
  { name: 'Ciao Bella Gelato', street: '132 Corte Madera Town Ctr', city: 'Corte Madera', state: 'CA' },
  { name: 'Yumi Yogurt', street: '1069 El Camino Real', city: 'Millbrae', state: 'CA' },
  { name: 'Cowabunga Creamery', street: '784 Laurel St', city: 'San Carlos', state: 'CA' },
  { name: 'Tutti Frutti', street: '1148 San Carlos Ave', city: 'San Carlos', state: 'CA' },
  { name: 'SnoCream Shaved Snow And Desserts', street: '856 N Delaware St', city: 'San Mateo', state: 'CA' },
  { name: 'Mission City Creamery', street: '2905 Park Ave', city: 'Santa Clara', state: 'CA' },
  { name: 'Cafe Delatti', street: '42 Elm St', city: 'Los Gatos', state: 'CA' },
  { name: 'Wildberry Yogurt', street: '656 Fremont Ave', city: 'Los Altos', state: 'CA' },
  { name: "JJ's Yogurt & Ice Cream", street: '1226 W Hillsdale Blvd', city: 'San Mateo', state: 'CA' },
  { name: 'FroZone Gelato', street: '32170 Dyer St', city: 'Union City', state: 'CA' },
  { name: 'Juice It Up', street: '1801 E Katella Ave', city: 'Anaheim', state: 'CA' },
  { name: "Paolo's Italian Gelato", street: '41 John St', city: 'Charleston', state: 'SC' },
  { name: 'Braums Ice Cream & Dairy Strs', street: '4645 Gus Thomasson Rd', city: 'Mesquite', state: 'TX' },
  { name: 'Steel City Pops', street: '337 Coneflower Dr', city: 'Garland', state: 'TX' },
  { name: 'A Different Twist', street: '6277 Saltsburg Rd', city: 'Penn Hills', state: 'PA' },
  { name: 'frogurt fresh frozen yogurt', street: '1486 Blackwood Clementon Rd', city: 'Clementon', state: 'NJ' },
  { name: 'McDash Ice Cream', street: '11405 S Harlem Ave', city: 'Worth', state: 'IL' },
  { name: 'Millions of Milkshakes', street: '8910 Santa Monica Blvd', city: 'West Hollywood', state: 'CA' },
  { name: "Whipp's", street: '110 E San Fernando St', city: 'San Jose', state: 'CA' },
  { name: "Jimbo's", street: '170 Jackson St', city: 'San Jose', state: 'CA' },
  { name: 'JT Express', street: '170 Jackson St', city: 'San Jose', state: 'CA' },
  { name: 'Fosters Freeze', street: '2285 McKee Rd', city: 'San Jose', state: 'CA' },
  { name: 'Fosters Freeze', street: '2280 Santa Rosa Ave', city: 'Santa Rosa', state: 'CA' },
  { name: 'Fosters Freeze', street: '400 E 18th St', city: 'Antioch', state: 'CA' },
  { name: 'Ice3 "ice cube" Creamery', street: '39957 Mission Blvd', city: 'Fremont', state: 'CA' },
  { name: 'Yogurt Zone', street: '1620 E Monte Vista Ave', city: 'Vacaville', state: 'CA' },
  // Now Batter 'N Icing (yelp.com, restaurantji.com)
  { name: 'Smallcakes Cupcakery and Creamery Danville', street: '95 Railroad Ave', city: 'Danville', state: 'CA' },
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
    id: 'scoopd-batter-n-icing-danville',
    name: "Batter 'N Icing",
    category: 'cupcake_shop',
    street: '95 Railroad Ave',
    city: 'Danville',
    state: 'CA',
    lat: 37.82314,
    lng: -122.00397,
  },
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
