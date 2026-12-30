// Decides which map places are shown as ice cream shops. The Shops tab and Add New both
// use it. A place has to earn its spot: either the map labels it as a frozen
// treat shop, or its name says so and the map doesn't say it's something else.

// Names or labels that can only mean frozen treats
const FROZEN_REGEX =
  /\b(ice ?creams?|gelato|gelati|gelateria|fro ?yo|frozen yog(h)?urts?|soft ?serve|sorbets?|sorbetto|sorbeteria|sherbets?|sundaes?|frozen custards?|frozen desserts?|frozen treats?|paletas?|paleteria|helados?|heladeria|neveria|kulfi|dondurma|italian ices?|water ice|shaved? ices?|shave ice|sno(w)? ?cones?|sno ?balls?|bingsu)\b/

// Creameries can also be butter and cheese makers, so the label has to agree
const CREAMERY_REGEX = /\b(creamery|creameries)\b/

// Shops that don't have ice cream in their names. Unlike a word such as
// "parlour", these are only accepted when the map calls the place food.
const CHAIN_REGEX =
  /\b(baskin robbins|ben (and|n) jerrys?|haagen dazs|cold stone|marble slab|dairy queen|carvel|sweet cow|salt (and|n) straw|jenis|van leeuwen|graeters|handels|brusters|menchies|pinkberry|yogurtland|sweetfrog|sweet frog|amorino|humphry slocombe|mcconnells|ample hills|caffe panna|tipsy scoop|andys frozen|kilwins|16 handles|tcby|fosters freeze|michoacana|orange leaf)\b/

// Other sweets. These places are hidden unless their name mentions ice cream too.
const OTHER_SWEETS_NAME_REGEX = /\b(cup ?cakes?|do(ugh)?nuts?|bundt)\b/

const DESSERT_LABEL_REGEX = /\b(desserts?|sweets?)\b/
const GROCERY_LABEL_REGEX = /\b(supermarket|grocery|convenience|deli)\b/
const CHEESE_LABEL_REGEX = /\b(cheese|dairy|farm|butter)\b/

const FOOD_LABEL_REGEX =
  /\b(catering|food|cafe|coffee|restaurant|eatery|diner|bakery|pastry|desserts?|sweets?|cakes?|cupcakes?|donuts?|doughnuts?|confectionery|candy|chocolate|creperie|crepes?|waffles?|juice|smoothies?|tea|deli|dairy|cheese|farm|bar|pub|supermarket|grocery|convenience|marketplace|kiosk)\b/

// Labels that say nothing about what a place sells
const VAGUE_LABEL_REGEX =
  /^(yes|building.*|commercial|retail|shop|amenity|place|house|unknown|address|service|establishment)$/

/** "Häagen-Dazs" and "haagen_dazs" both become "haagen dazs". */
function toPlainText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function getLabels(categories) {
  return (Array.isArray(categories) ? categories : [categories])
    .map(toPlainText)
    .filter((label) => label && !VAGUE_LABEL_REGEX.test(label))
}

/**
 * `categories` are the map's labels for the place, the most specific ones only:
 * a parent group like "ice cream and dessert" would let every bakery in.
 */
export function isIceCreamShop({ name, categories = [] }) {
  const plainName = toPlainText(name)
  const labels = getLabels(categories)
  const nameSaysFrozen = FROZEN_REGEX.test(plainName)

  if (OTHER_SWEETS_NAME_REGEX.test(plainName) && !nameSaysFrozen) return false
  if (labels.some((label) => FROZEN_REGEX.test(label))) return true

  const isFood = labels.some((label) => FOOD_LABEL_REGEX.test(label))
  if (labels.length > 0 && !isFood) return false
  if (nameSaysFrozen) return true
  if (!isFood) return false
  if (CREAMERY_REGEX.test(plainName)) {
    return !labels.some((label) => CHEESE_LABEL_REGEX.test(label))
  }
  if (CHAIN_REGEX.test(plainName)) {
    // "La Michoacana" is a paleta shop in one town and a grocery in the next
    return !labels.some((label) => GROCERY_LABEL_REGEX.test(label))
  }
  // A dessert shop called "The Scoop" is a fair bet; a salon called that isn't
  return (
    labels.some((label) => DESSERT_LABEL_REGEX.test(label)) &&
    /\b(scoops?|cones?|custard|creams?)\b/.test(plainName)
  )
}

/**
 * For a search by name, where the person already knows the place: keeps anywhere
 * that sells food, and places the map has no label for, but not salons or banks.
 */
export function couldSellIceCream({ name, categories = [] }) {
  const labels = getLabels(categories)
  return (
    labels.length === 0 ||
    labels.some(
      (label) => FOOD_LABEL_REGEX.test(label) || FROZEN_REGEX.test(label)
    ) ||
    isIceCreamShop({ name, categories })
  )
}

/** What the place is called in lists, in plain words. */
export function getIceCreamLabel({ name, categories = [] }) {
  const text = [toPlainText(name), ...getLabels(categories)].join(' ')
  if (/\b(gelato|gelati|gelateria)\b/.test(text)) return 'Gelato'
  if (/\b(fro ?yo|frozen yog(h)?urts?)\b/.test(text)) return 'Frozen yogurt'
  if (/\b(paletas?|paleteria|michoacana)\b/.test(text)) return 'Paletas'
  if (/\b(shaved? ices?|sno(w)? ?cones?|sno ?balls?|bingsu)\b/.test(text)) {
    return 'Shaved ice'
  }
  return 'Ice cream'
}
