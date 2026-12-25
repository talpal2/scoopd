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
  'olive oil', 'balsamic', 'vinegar', 'soy sauce', 'fish sauce', 'hot sauce', 'hot honey',
  'sriracha', 'tabasco', 'gochujang', 'miso', 'mustard', 'ketchup', 'mayo', 'mayonnaise',
  'ranch dressing', 'worcestershire', 'bbq', 'barbecue', 'gravy', 'relish', 'hummus',
  'chili crisp',
  // Cheeses
  'blue cheese', 'bleu cheese', 'gorgonzola', 'roquefort', 'stilton', 'goat cheese', 'cheddar',
  'parmesan', 'parmigiano', 'brie', 'camembert', 'feta', 'gouda', 'gruyere', 'manchego',
  'pecorino', 'mozzarella', 'halloumi', 'swiss cheese', 'american cheese', 'mac and cheese',
  'mac n cheese', 'nacho',
  // Vegetables
  'corn', 'potato', 'sweet potato', 'yam', 'tater', 'carrot', 'parsnip', 'turnip', 'radish',
  'squash', 'zucchini', 'eggplant', 'broccoli', 'cauliflower', 'cabbage', 'brussels sprout',
  'kimchi', 'sauerkraut', 'garlic', 'onion', 'shallot', 'leek', 'chive', 'scallion', 'pickle',
  'pickled', 'beet', 'beetroot', 'tomato', 'cucumber', 'celery', 'asparagus', 'artichoke',
  'spinach', 'kale', 'lettuce', 'arugula', 'okra', 'pea', 'edamame', 'chickpea', 'lentil',
  'mushroom', 'porcini', 'black truffle', 'white truffle', 'truffle oil', 'olive', 'caper',
  'horseradish', 'wasabi', 'seaweed', 'nori',
  // Herbs and spices
  'rosemary', 'thyme', 'sage', 'dill', 'bay leaf', 'oregano', 'parsley', 'cilantro', 'tarragon',
  'fennel', 'curry', 'turmeric', 'cumin', 'coriander', 'paprika', 'sumac', 'zaatar', 'old bay',
  'pepper', 'peppercorn', 'szechuan', 'sichuan',
  // Spicy
  'jalapeno', 'habanero', 'chipotle', 'serrano', 'cayenne', 'chili', 'chile',
  // Meat, fish and bugs
  'bacon', 'ham', 'prosciutto', 'pancetta', 'pepperoni', 'salami', 'chorizo', 'sausage',
  'hot dog', 'beef', 'steak', 'pork', 'jerky', 'chicken', 'duck', 'turkey', 'liver', 'foie gras',
  'bone marrow', 'lard', 'lobster', 'crab', 'crawfish', 'shrimp', 'clam', 'oyster', 'salmon',
  'tuna', 'eel', 'octopus', 'squid', 'squid ink', 'sea urchin', 'caviar', 'anchovy', 'anchovies',
  'cricket', 'mealworm',
  // Everything else
  'bagel', 'sourdough', 'pumpernickel', 'pizza', 'taco', 'burger', 'french fry', 'french fries',
  'ramen', 'sushi', 'stuffing', 'smoke', 'smoked', 'charcoal', 'hay', 'pine', 'spruce', 'cedar',
  'tobacco',
]

// Sweets and everyday flavors that only sound like one of the above
const NOT_ODD = [
  'candy corn', 'caramel corn', 'kettle corn', 'corn flake', 'corn syrup', 'carrot cake',
  'purple yam', 'dr pepper', 'choco taco',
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
