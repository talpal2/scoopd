import { getCheckInFlavorEntries, splitComboName } from './flavorBreakdown'

// Words that can come with "vanilla" and still leave it plain
const PLAIN_VANILLA_WORDS = new Set([
  'vanilla', 'bean', 'beans', 'french', 'madagascar', 'bourbon', 'tahitian', 'mexican',
  'philadelphia', 'classic', 'homemade', 'old', 'fashioned', 'plain', 'simple', 'pure',
  'natural', 'real', 'double', 'triple', 'extra', 'the', 'a', 'and', 'ice', 'cream', 'gelato',
  'custard', 'frozen', 'soft', 'serve', 'swirl', 'vegan', 'dairy', 'free', 'oat', 'milk',
])

// Foods you don't expect in ice cream. Flavors that are everyday favorites somewhere, such as
// ube, taro, red bean, avocado or black sesame, are left out on purpose.
const ODD_INGREDIENTS = [
  // Oils, vinegars and sauces
  'olive oil', 'balsamic', 'vinegar', 'soy sauce', 'fish sauce', 'hot sauce', 'sriracha',
  'gochujang', 'miso', 'mustard', 'ketchup', 'mayo', 'mayonnaise', 'gravy', 'chili crisp',
  // Cheeses
  'blue cheese', 'bleu cheese', 'gorgonzola', 'roquefort', 'goat cheese', 'cheddar', 'parmesan',
  'parmigiano', 'brie', 'feta', 'gouda', 'manchego', 'pecorino', 'mac and cheese',
  // Vegetables and herbs
  'corn', 'garlic', 'onion', 'shallot', 'pickle', 'beet', 'beetroot', 'tomato', 'cucumber',
  'celery', 'asparagus', 'artichoke', 'spinach', 'kale', 'pea', 'mushroom', 'black truffle',
  'white truffle', 'truffle oil', 'olive', 'rosemary', 'thyme', 'sage', 'dill', 'bay leaf',
  'horseradish', 'wasabi', 'seaweed', 'nori',
  // Spicy
  'jalapeno', 'habanero', 'chipotle', 'serrano', 'cayenne', 'ghost pepper', 'chili', 'chile',
  'black pepper', 'pink pepper', 'peppercorn', 'szechuan', 'sichuan',
  // Meat and fish
  'bacon', 'ham', 'prosciutto', 'chorizo', 'sausage', 'foie gras', 'bone marrow', 'fried chicken',
  'turkey', 'lobster', 'crab', 'oyster', 'squid ink', 'caviar', 'anchovy',
  // Everything else
  'everything bagel', 'charcoal', 'hay', 'tobacco',
]

// Sweets that only sound like one of the above
const NOT_ODD = [
  'candy corn', 'caramel corn', 'kettle corn', 'corn flake', 'corn syrup',
]

function toWords(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’‘]/g, '')
    .replace(/&/g, ' and ')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

const makeMatcher = (phrases, flags) => new RegExp(` (?:${phrases.join('|')})(?:e?s)?(?= )`, flags)
const ODD_PATTERN = makeMatcher(ODD_INGREDIENTS)
const NOT_ODD_PATTERN = makeMatcher(NOT_ODD, 'g')

/** Each flavor in a scoop once, lowercase, with the two halves of a combo apart. */
export function getFlavorNames(checkIn) {
  const names = getCheckInFlavorEntries(checkIn)
    .flatMap((entry) => splitComboName(entry.name))
    .map((name) => toWords(name).join(' ') || name.toLowerCase())
  return [...new Set(names)]
}

/** "Vanilla", "French Vanilla" or "Vanilla Bean", but not "Vanilla Fudge". */
export function isPlainVanilla(name) {
  const words = toWords(name)
  return words.includes('vanilla') && words.every((word) => PLAIN_VANILLA_WORDS.has(word))
}

/** Whether a flavor has something you don't expect in ice cream, like olive oil or corn. */
export function isOddFlavor(name) {
  return ODD_PATTERN.test(` ${toWords(name).join(' ')} `.replace(NOT_ODD_PATTERN, ' '))
}
