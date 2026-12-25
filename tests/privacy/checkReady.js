import { whyNotReady } from './practice.js'

const problem = await whyNotReady()
if (problem) {
  const title = 'Privacy was not checked'
  console.log(process.env.GITHUB_ACTIONS ? `::error title=${title}::${problem}` : `${title}. ${problem}`)
  process.exitCode = 1
} else {
  console.log('The practice database is awake.')
}
