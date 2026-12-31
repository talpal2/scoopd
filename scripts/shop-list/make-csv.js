import { readFileSync, writeFileSync } from 'node:fs'
import { cleanShops } from './clean.js'

// Usage: node make-csv.js places.jsonl shops.csv

const COLUMNS = ['id', 'name', 'category', 'street', 'city', 'state', 'lat', 'lng', 'search_text', 'chain']

const [input, output] = process.argv.slice(2)
const places = readFileSync(input, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
const shops = cleanShops(places)
const toCell = (value) => `"${String(value).replaceAll('"', '""')}"`
const lines = shops.map((shop) => COLUMNS.map((column) => toCell(shop[column])).join(','))
writeFileSync(output, `${[COLUMNS.join(','), ...lines].join('\n')}\n`)
console.log(`Kept ${shops.length} shops of ${places.length} places`)
