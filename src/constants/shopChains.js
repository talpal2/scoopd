// Ice cream chains we have checked: which shops belong together on a shop's page.
//
// A shop in our US list joins a chain only when its name starts with one of `names`
// AND its listing links to one of `sites`, the chain's own website. When in doubt,
// leave a chain or a website out: a shop on its own is fine, a wrong group isn't.
// So never add a name that unrelated shops share, like "The Scoop" or "La Michoacana",
// and never a website that lists other shops too, like Facebook or DoorDash.
//
// `soldInStores`: store-bought pints with exactly one of `names` count toward the chain.
// `servesMeals`: its shops can be listed as restaurants and still be ice cream shops.
export const SHOP_CHAINS = [
  { id: 'jenis', name: "Jeni's", names: ["Jeni's", "Jeni's Splendid Ice Creams"], sites: ['jenis.com'], soldInStores: true },
  { id: 'ben-jerrys', name: "Ben & Jerry's", names: ["Ben & Jerry's"], sites: ['benjerry.com'], soldInStores: true },
  { id: 'salt-straw', name: 'Salt & Straw', names: ['Salt & Straw'], sites: ['saltandstraw.com'], soldInStores: true },
  { id: 'van-leeuwen', name: 'Van Leeuwen', names: ['Van Leeuwen'], sites: ['vanleeuwenicecream.com'], soldInStores: true },
  { id: 'haagen-dazs', name: 'Häagen-Dazs', names: ['Häagen-Dazs'], sites: ['haagen-dazs.com', 'haagendazs.com', 'haagendazs.us', 'icecream.com'], soldInStores: true },
  { id: 'graeters', name: "Graeter's", names: ["Graeter's"], sites: ['graeters.com'], soldInStores: true },
  { id: 'humphry-slocombe', name: 'Humphry Slocombe', names: ['Humphry Slocombe'], sites: ['humphryslocombe.com'], soldInStores: true },
  { id: 'mcconnells', name: "McConnell's", names: ["McConnell's", "McConnell's Fine Ice Creams"], sites: ['mcconnells.com'], soldInStores: true },
  { id: 'caffe-panna', name: 'Caffè Panna', names: ['Caffè Panna'], sites: ['caffepanna.com'], soldInStores: true },
  // Not in the US, so its shops are in CHECKED_SHOPS below
  { id: 'duck-island', name: 'Duck Island', names: ['Duck Island'], sites: [], soldInStores: true },

  { id: 'handels', name: "Handel's", names: ["Handel's"], sites: ['handelsicecream.com'] },
  { id: 'carvel', name: 'Carvel', names: ['Carvel'], sites: ['carvel.com'] },
  { id: 'culvers', name: "Culver's", names: ["Culver's"], sites: ['culvers.com'], servesMeals: true },
  { id: 'emack-bolios', name: "Emack & Bolio's", names: ["Emack & Bolio's"], sites: ['emackandbolios.com'] },
  { id: 'halo-pub', name: 'Halo Pub', names: ['Halo Pub'], sites: ['halofarm.com'] },
  { id: 'lick', name: 'Lick', names: ['Lick Honest Ice Creams'], sites: ['ilikelick.com'] },
  { id: 'mount-desert-island', name: 'Mount Desert Island', names: ['Mount Desert Island Ice Cream'], sites: ['mdiic.com'] },
  { id: 'the-screamery', name: 'The Screamery', names: ['The Screamery'], sites: ['thescreamery.com'] },
  { id: 'whiteys', name: "Whitey's", names: ["Whitey's"], sites: ['whiteysicecream.com'] },
  // The one in Ohio. Mitchell's in San Francisco is a different company.
  { id: 'mitchells-ohio', name: "Mitchell's", names: ["Mitchell's"], sites: ['mitchellshomemade.com'] },

  // The last three belong to companies that run many Dairy Queens
  { id: 'dairy-queen', name: 'Dairy Queen', names: ['Dairy Queen', 'DQ'], sites: ['dairyqueen.com', 'dq.com', 'dqtexas.com', 'fourteenfoods.com', 'fourteenfoods.net', 'smithdq.com'], servesMeals: true },
  { id: 'baskin-robbins', name: 'Baskin-Robbins', names: ['Baskin-Robbins'], sites: ['baskinrobbins.com', 'baskin-robbins.com'] },
  { id: 'cold-stone', name: 'Cold Stone', names: ['Cold Stone', 'Coldstone'], sites: ['coldstonecreamery.com', 'ordercoldstone.com'] },
  { id: 'freddys', name: "Freddy's", names: ["Freddy's"], sites: ['freddys.com', 'freddysusa.com'], servesMeals: true },
  { id: 'ritas', name: "Rita's", names: ["Rita's"], sites: ['ritasice.com', 'ritasfranchises.com'] },
  { id: 'braums', name: "Braum's", names: ["Braum's"], sites: ['braums.com', 'braumscareers.com'], servesMeals: true },
  { id: 'menchies', name: "Menchie's", names: ["Menchie's"], sites: ['menchies.com'] },
  { id: 'jeremiahs', name: "Jeremiah's", names: ["Jeremiah's Italian Ice"], sites: ['jeremiahsice.com'] },
  { id: 'andys', name: "Andy's", names: ["Andy's Frozen Custard"], sites: ['eatandys.com'] },
  { id: 'brusters', name: "Bruster's", names: ["Bruster's"], sites: ['brusters.com', 'brustersicecream.com'] },
  { id: 'yogurtland', name: 'Yogurtland', names: ['Yogurtland'], sites: ['yogurtland.com', 'yogurt-land.com'] },
  { id: 'kilwins', name: 'Kilwins', names: ['Kilwins'], sites: ['kilwins.com'] },
  { id: 'sweetfrog', name: 'sweetFrog', names: ['sweetFrog', 'Sweet Frog'], sites: ['sweetfrog.com', 'sweetfrogyogurt.com'] },
  // Great American Cookies is its sister company, and the two often share a shop
  { id: 'marble-slab', name: 'Marble Slab', names: ['Marble Slab'], sites: ['marbleslab.com', 'marbleslabfranchise.com', 'greatamericancookies.com'] },
  { id: 'pelicans', name: "Pelican's", names: ["Pelican's SnoBalls"], sites: ['pelicanssnoballs.com'] },
  { id: 'tcby', name: 'TCBY', names: ['TCBY'], sites: ['tcby.com'] },
  { id: 'bahama-bucks', name: "Bahama Buck's", names: ["Bahama Buck's"], sites: ['bahamabucks.com'] },
  { id: 'ralphs', name: "Ralph's", names: ["Ralph's Famous Italian Ices", "Ralph's Italian Ice", "Ralph's Italian Ices"], sites: ['ralphsices.com'] },
  { id: 'fosters-freeze', name: 'Fosters Freeze', names: ['Fosters Freeze'], sites: ['fostersfreeze.com'] },
  { id: 'sub-zero', name: 'Sub Zero', names: ['Sub Zero', 'SubZero'], sites: ['subzeroicecream.com'] },
  { id: 'orange-leaf', name: 'Orange Leaf', names: ['Orange Leaf'], sites: ['orangeleafyogurt.com'] },
  { id: 'pinkberry', name: 'Pinkberry', names: ['Pinkberry'], sites: ['pinkberry.com'] },
  { id: 'whits', name: "Whit's", names: ["Whit's Frozen Custard"], sites: ['whitscustard.com', 'whitsfrozencustard.com'] },
  { id: '16-handles', name: '16 Handles', names: ['16 Handles'], sites: ['16handles.com'] },
  // Its page of open restaurants only: listings with its older addresses are often closed
  { id: 'friendlys', name: "Friendly's", names: ["Friendly's"], sites: ['locations.friendlysrestaurants.com'], servesMeals: true },
  { id: 'oberweis', name: 'Oberweis', names: ['Oberweis'], sites: ['oberweis.com', 'oberweisdairy.com'] },
  { id: 'ritters', name: "Ritter's", names: ["Ritter's"], sites: ['ritters.com'] },
  { id: 'creamistry', name: 'Creamistry', names: ['Creamistry'], sites: ['creamistry.com'] },
  { id: 'good-times', name: 'Good Times', names: ['Good Times Burgers'], sites: ['goodtimesburgers.com'], servesMeals: true },
  { id: 'amorino', name: 'Amorino', names: ['Amorino'], sites: ['amorino.com'] },
  { id: 'afters', name: 'Afters', names: ['Afters'], sites: ['aftersicecream.com'] },
  { id: 'amys', name: "Amy's", names: ["Amy's"], sites: ['amysicecreams.com'] },
  { id: 'jp-licks', name: 'J.P. Licks', names: ['J.P. Licks'], sites: ['jplicks.com'] },
]

/**
 * Shops confirmed by hand, for places our US list doesn't cover. Say where it was
 * confirmed.
 */
export const CHECKED_SHOPS = [
  // New Zealand Herald, "Duck Island Ice Cream Has Finally Opened In Ponsonby"
  { chain: 'duck-island', name: 'Duck Island Ice Cream', address: '182 Ponsonby Road', city: 'Auckland', lat: -36.8545818, lng: 174.7456368 },
  // Metro, "Camper Coffee and Duck Island Ice Cream ... Newmarket's Osborne St"
  { chain: 'duck-island', name: 'Duck Island Ice Cream', address: '2-8 Osborne Street', city: 'Auckland', lat: -36.867747, lng: 174.7772297 },
]
