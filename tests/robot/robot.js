import { expect, test as base } from '@playwright/test'
import { logInAs, PRACTICE_URL } from '../privacy/practice.js'

// The robot is a made-up member of the practice database, separate from the ones the
// privacy tests use, so the two can run at the same time.
const ROBOT = 'robot_rae'
// Another one, whose scoop the robot reports and who it blocks
const OTHER = 'robot_riley'
// Kept on practice between runs, because members can't delete shops
export const SHOP = 'Robot Test Shop'
const SHOP_ID = 'robot-test-shop'

async function ok(request) {
  const { data, error } = await request
  if (error) throw new Error(error.message)
  return data
}

/** Removes what an earlier run left behind, so every run starts the same way. */
async function cleanUp({ db, id }) {
  await ok(db.from('check_ins').delete().eq('user_id', id))
  await ok(db.from('want_to_scoop').delete().eq('user_id', id))
  await ok(db.from('blocks').delete().eq('blocker_id', id))
}

/** Saves a scoop straight to the practice database, for tests about something else. */
export async function addScoop({ db, id }, flavorName) {
  const shop = await ok(db.from('makers').select('id').eq('osm_id', SHOP_ID).single())
  const findFlavor = () =>
    ok(db.from('flavors').select('id').eq('maker_id', shop.id).eq('name', flavorName).limit(1))
  let [flavor] = await findFlavor()
  if (!flavor) {
    await ok(db.from('flavors').insert({ maker_id: shop.id, name: flavorName, created_by: id }))
    ;[flavor] = await findFlavor()
  }
  await ok(db.from('check_ins').insert({ user_id: id, flavor_id: flavor.id, rating: 4 }))
}

/** Comments on the newest scoop of `owner`, straight into the practice database. */
export async function addComment(member, owner, body) {
  const [scoop] = await ok(
    member.db
      .from('check_ins')
      .select('id')
      .eq('user_id', owner.id)
      .order('created_at', { ascending: false })
      .limit(1)
  )
  return ok(
    member.db
      .from('comments')
      .insert({ checkin_id: scoop.id, user_id: member.id, body })
      .select('id')
      .single()
  )
}

export const giveCommentScoop = ({ db, id }, comment) =>
  ok(db.from('comment_reactions').insert({ comment_id: comment.id, user_id: id }))

/** What is really saved, whatever the screen says. */
export const savedScoops = ({ db, id }) =>
  ok(db.from('check_ins').select('rating, comment, flavors(name)').eq('user_id', id))
export const savedDays = ({ db, id }) =>
  ok(db.from('check_ins').select('had_on, had_time').eq('user_id', id))
export const savedWants = ({ db, id }) =>
  ok(db.from('want_to_scoop').select('shop_name').eq('user_id', id))
export const savedCommentScoops = ({ db }, comment) =>
  ok(db.from('comment_reactions').select('user_id').eq('comment_id', comment.id))
export const savedBlocks = ({ db, id }) =>
  ok(db.from('blocks').select('blocked_id').eq('blocker_id', id))

/** Taps something that must already be on the screen, without scrolling to it first. */
export async function tap(button) {
  await expect(button).toBeInViewport({ ratio: 0.95 })
  await button.click()
}

export async function logInToApp(page) {
  await page.goto('/')
  await page.getByLabel('Email').fill(`${ROBOT}@example.com`)
  await page.getByLabel('Password', { exact: true }).fill(process.env.PRACTICE_TESTER_PASSWORD)
  await page.getByRole('button', { name: 'Log in', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Log a scoop' })).toBeVisible()
}

async function asMember(username, run) {
  const member = await logInAs(username)
  await cleanUp(member)
  await run(member)
  await cleanUp(member)
  await member.db.auth.signOut({ scope: 'local' })
}

export const test = base.extend({
  // The robot's own way into the practice database, to set up and to check what was saved
  // eslint-disable-next-line no-empty-pattern -- Playwright needs the braces
  robot: ({}, run) => asMember(ROBOT, run),
  // eslint-disable-next-line no-empty-pattern -- Playwright needs the braces
  other: ({}, run) => asMember(OTHER, run),

  // Nothing but the app and the practice database: no map services, and never live
  page: async ({ page, baseURL }, run) => {
    const allowed = [new URL(baseURL).host, new URL(PRACTICE_URL).host]
    await page.route(
      (url) => /^https?:$/.test(url.protocol) && !allowed.includes(url.host),
      (route) => route.abort()
    )
    await run(page)
  },
})

export { expect }
