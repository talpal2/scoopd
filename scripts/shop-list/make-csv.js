import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { cleanShops } from './clean.js'

// Usage: node make-csv.js places.jsonl shops.csv

const COLUMNS = ['id', 'name', 'category', 'street', 'city', 'state', 'lat', 'lng', 'search_text', 'chain']

const [input, output] = process.argv.slice(2)
const places = readFileSync(input, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
const shops = cleanShops(places)
const toCell = (value) => `"${String(value).replaceAll('"', '""')}"`
const lines = shops.map((shop) => COLUMNS.map((column) => toCell(shop[column])).join(','))
writeFileSync(output, `${[COLUMNS.join(','), ...lines].join('\n')}\n`)
// Shown on the run's page on GitHub, so anyone can look through the chains it made
const found = new Map()
for (const { chain } of shops) if (chain.includes('|')) found.set(chain, (found.get(chain) || 0) + 1)
if (process.env.GITHUB_STEP_SUMMARY) {
  const rows = [...found]
    .sort((a, b) => b[1] - a[1])
    .map(([chain, count]) => `| ${chain.split('|').reverse().join(' | ')} | ${count} |`)
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    [
      `## ${found.size} chains found automatically`,
      'If one is wrong, add its website to `NOT_CHAINS` in `scripts/shop-list/corrections.js`.',
      '',
      '| Chain | Website | Shops |',
      '| --- | --- | --- |',
      ...rows,
      '',
    ].join('\n')
  )
}
console.log(`Found ${found.size} chains automatically`)
console.log(`Kept ${shops.length} shops of ${places.length} places`)
