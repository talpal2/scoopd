// Shops Overture gets wrong, put right by hand. The monthly update applies these
// each time, so a mistake doesn't come back. Check a shop's own website or a second
// source first, and say what was wrong.

/** Listings to leave out: renamed, closed or at the wrong address. */
export const WRONG_LISTINGS = [
  // Renamed Lana's in 2020 (lanasoakland.com/about-us)
  { name: 'Cookiebar Creamery', street: '517 8th St', city: 'Oakland', state: 'CA' },
  // The shop is on Webster Street
  { name: 'Cookiebar', street: '1205 Park St', city: 'Alameda', state: 'CA' },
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
]
