import {
  addComment,
  addScoop,
  expect,
  giveCommentScoop,
  logInToApp,
  savedBlocks,
  savedCommentScoops,
  savedDays,
  savedScoops,
  savedWants,
  SHOP,
  tap,
  test,
} from './robot.js'

const button = (within, name) => within.getByRole('button', { name, exact: true })
const heading = (page, name) => page.getByRole('heading', { name, exact: true })
const shopInSearch = (page) => page.getByRole('button', { name: new RegExp(`^${SHOP}`) })
// Shops in a list have a heading too, one level lower
const shopPage = (page, name) => page.getByRole('heading', { name, exact: true, level: 2 })
const flavorBox = (page) => page.getByPlaceholder('e.g., Honey Lavender, Mint Chip')

test('logs, edits and deletes a scoop', async ({ page, robot }) => {
  await logInToApp(page)
  const card = page.getByRole('article').filter({ hasText: 'Robot Rae' })

  await test.step('log', async () => {
    await tap(button(page, 'Log a scoop'))
    await expect(heading(page, 'Log a Scoop')).toBeVisible()
    await page.getByPlaceholder('Search name or city').fill(SHOP)
    await shopInSearch(page).click()
    await flavorBox(page).fill('Robot Vanilla')
    await page.getByLabel('Rating', { exact: true }).fill('4.5')
    await button(page, 'Toppings, mix-ins or dipped').click()
    const mixIns = page.getByRole('group', { name: 'Mix-ins' })
    await button(page, 'Rainbow sprinkles').click()
    await button(mixIns, 'Add your own').click()
    await page.getByLabel('Add your own to Mix-ins').fill('loose bolts')
    await tap(button(page, 'Done'))
    await page.getByLabel('Comment', { exact: true }).fill('Beep boop')
    await tap(button(page, 'Post Scoop!'))

    await expect(heading(page, 'Log a Scoop')).toBeHidden()
    await expect(card).toContainText('Robot Vanilla')
    await expect(card).toContainText('4.5')
    await expect(card).toContainText('Beep boop')
    await expect(card).toContainText('with loose bolts and rainbow sprinkles')
    expect(await savedScoops(robot)).toEqual([
      { rating: 4.5, comment: 'Beep boop', flavors: { name: 'Robot Vanilla' } },
    ])
  })

  await test.step('edit', async () => {
    await button(card, 'Scoop options').click()
    await tap(button(card, 'Edit scoop'))
    await expect(heading(page, 'Edit Scoop')).toBeVisible()
    await button(page, 'Remove Loose bolts').click()
    await page.getByLabel('Rating', { exact: true }).fill('2.5')
    await page.getByLabel('Comment', { exact: true }).fill('Does not compute')
    await tap(button(page, 'Save Changes'))

    await expect(heading(page, 'Edit Scoop')).toBeHidden()
    await expect(card).toContainText('2.5')
    await expect(card).toContainText('Does not compute')
    await expect(card).toContainText('with rainbow sprinkles')
    expect(await savedScoops(robot)).toEqual([
      { rating: 2.5, comment: 'Does not compute', flavors: { name: 'Robot Vanilla' } },
    ])
  })

  await test.step('change the day it was had', async () => {
    await button(card, 'Scoop options').click()
    await tap(button(card, 'Edit scoop'))
    await button(page, 'Change when you had this').click()
    await page.getByLabel('Day', { exact: true }).fill('2026-07-04')
    await tap(button(page, 'Save Changes'))

    await expect(heading(page, 'Edit Scoop')).toBeHidden()
    await expect(card).toContainText('Jul 4, 2026')
    expect(await savedDays(robot)).toEqual([{ had_on: '2026-07-04', had_time: null }])
  })

  await test.step('delete', async () => {
    await button(card, 'Scoop options').click()
    await tap(button(card, 'Delete scoop'))
    await tap(button(card, 'Confirm'))

    await expect(card).toHaveCount(0)
    expect(await savedScoops(robot)).toEqual([])
  })
})

test("opens and closes a shop's page", async ({ page, robot }) => {
  await addScoop(robot, 'Robot Vanilla')
  await logInToApp(page)

  await tap(button(page, `${SHOP}, Testville`))
  await expect(heading(page, SHOP)).toBeVisible()
  await expect(page.getByRole('button', { name: /^Robot Vanilla/ })).toBeVisible()

  // The X has to stay in reach at the bottom of the longest tab too
  await tap(page.getByRole('tab', { name: 'Info' }))
  await button(page, 'Something wrong with this shop?').scrollIntoViewIfNeeded()
  await tap(button(page, 'Close'))
  await expect(heading(page, SHOP)).toBeHidden()

  // Nothing invisible is left lying over the app
  await tap(button(page, 'Profile'))
  await expect(heading(page, 'Profile')).toBeVisible()
})

test('takes a shop off Want to Scoop once a scoop is logged there', async ({ page, robot }) => {
  await logInToApp(page)
  await tap(button(page, 'Profile'))
  await tap(button(page, 'Want to Scoop'))
  const onList = button(page, `Log a scoop at ${SHOP}`)

  await test.step('save the shop', async () => {
    await page.getByLabel('Search for a shop to add to your list').fill(SHOP)
    await shopInSearch(page).click()
    await tap(button(page, 'Save the shop'))
    await expect(page.getByText(`${SHOP} is on your Want to Scoop list`)).toBeVisible()
    await expect(onList).toBeVisible()
    expect(await savedWants(robot)).toEqual([{ shop_name: SHOP }])
  })

  await test.step('log a scoop there', async () => {
    await tap(onList)
    await expect(heading(page, 'Log a Scoop')).toBeVisible()
    await expect(page.getByPlaceholder('Search name or city')).toHaveValue(SHOP)
    await flavorBox(page).fill('Robot Vanilla')
    await tap(button(page, 'Post Scoop!'))
    await expect(heading(page, 'Log a Scoop')).toBeHidden()
    expect(await savedScoops(robot)).toHaveLength(1)
  })

  await test.step('see it come off the list', async () => {
    await expect(page.getByText(`${SHOP} is off your Want to Scoop list`)).toBeVisible()
    await tap(button(page, 'Profile'))
    await tap(button(page, 'Want to Scoop'))
    await expect(page.getByText('What do you want to scoop next?')).toBeVisible()
    await expect(onList).toHaveCount(0)
    expect(await savedWants(robot)).toEqual([])
  })
})

test('looks up a shop by name in Shops', async ({ page, robot }) => {
  await addScoop(robot, 'Robot Vanilla')
  await logInToApp(page)
  await tap(button(page, 'Shops'))
  const search = page.getByLabel('Find any shop by name')

  await test.step('one with scoops', async () => {
    await search.fill(SHOP)
    await tap(shopInSearch(page))
    await expect(heading(page, SHOP)).toBeVisible()
    await expect(page.getByRole('button', { name: /^Robot Vanilla/ })).toBeVisible()
    await tap(button(page, 'Close'))
    await expect(search).toHaveValue('')
  })

  await test.step('one nobody has logged, from our US list', async () => {
    await search.fill('Dairy Queen')
    // Its street number tells it from a "Dairy Queen Grill & Chill", and from the
    // Dairy Queen in the list of shops underneath
    await tap(page.getByRole('button', { name: /^Dairy Queen\s*\d/ }).first())
    await expect(shopPage(page, 'Dairy Queen')).toBeVisible()
    await expect(page.getByText('No flavors logged here yet. Be the first!')).toBeVisible()
  })

  await test.step('one in the list: the first tap selects it, the second opens its page', async () => {
    await tap(button(page, 'Close'))
    // The first shop in the list starts out selected
    const row = page.getByRole('listitem').nth(1)
    const name = await row.getByRole('heading').textContent()
    // The empty edge beside the text, below the rounded corner
    await row.click({ position: { x: 6, y: 45 } })
    await expect(button(row, "See the shop's page")).toBeVisible()
    await expect(shopPage(page, name)).toBeHidden()
    await row.click({ position: { x: 6, y: 45 } })
    await expect(shopPage(page, name)).toBeVisible()
  })
})

test('searches the part of the map that is showing in Shops', async ({ page }) => {
  await logInToApp(page)
  await tap(button(page, 'Shops'))
  const searchArea = button(page, 'Search this area')
  const map = page.locator('.leaflet-container')
  await expect(page.getByText(/Found \d+ spot/)).toBeVisible()
  // Only once the person has moved the map
  await expect(searchArea).toBeHidden()

  await test.step('move the map and search there', async () => {
    const box = await map.boundingBox()
    await page.mouse.move(box.x + 250, box.y + 200)
    await page.mouse.down()
    await page.mouse.move(box.x + 200, box.y + 150, { steps: 5 })
    await page.mouse.up()
    await tap(searchArea)
    await expect(searchArea).toBeHidden()
    await expect(page.getByLabel('Location lookup')).toHaveAttribute('placeholder', 'Map area')
    await expect(page.getByText('Distances are from the middle of the map')).toBeVisible()
  })

  await test.step('zoom out too far to search', async () => {
    const zoomOut = button(page, 'Zoom out')
    for (let i = 0; i < 3; i += 1) {
      await zoomOut.click()
      // One step has to finish before the map takes the next
      await page.waitForTimeout(500)
    }
    await tap(button(page, 'Zoom in to search'))
    await expect(searchArea).toBeVisible()
  })
})

test('gives a Scoop! to a comment, and hears about one', async ({ page, robot, other }) => {
  await addScoop(robot, 'Robot Vanilla')
  const theirs = await addComment(other, robot, 'Needs more bolts')
  const mine = await addComment(robot, robot, 'Crunchy')
  await giveCommentScoop(other, mine)
  await logInToApp(page)
  const card = page.getByRole('article').filter({ hasText: 'Robot Rae' })
  await button(card, 'Comments (2)').click()
  const comment = card.getByRole('listitem').filter({ hasText: 'Needs more bolts' })
  const scoopIt = button(comment, 'Scoop! this comment')

  await test.step('give one and see who did', async () => {
    await scoopIt.click()
    await expect(scoopIt).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => savedCommentScoops(robot, theirs)).toEqual([{ user_id: robot.id }])
    await button(comment, '1 person gave a Scoop! See who').click()
    await expect(page.getByText('@robot_riley: Needs more bolts')).toBeVisible()
    await expect(page.getByText('@robot_rae', { exact: true }).last()).toBeVisible()
    await tap(button(page, 'Close'))
  })

  await test.step('take it back', async () => {
    await expect(scoopIt).toBeEnabled()
    await scoopIt.click()
    await expect(scoopIt).toHaveAttribute('aria-pressed', 'false')
    await expect.poll(() => savedCommentScoops(robot, theirs)).toEqual([])
  })

  await test.step('find theirs in the bell', async () => {
    await page.getByRole('button', { name: /notifications/i }).first().click()
    await expect(page.getByText('Robot Riley gave a Scoop! to your comment: "Crunchy"')).toBeVisible()
  })
})

test('reports a scoop, blocks someone and unblocks them', async ({ page, robot, other }) => {
  // A fresh one, because the feed starts with only the newest
  await addScoop(other, 'Robot Vanilla')
  await logInToApp(page)
  await button(page, 'Everyone').click()
  const cards = page.getByRole('article').filter({ hasText: 'Robot Riley' })
  // By name, because the last card is still fading out when the next one opens
  const dialog = (name) => page.getByRole('dialog', { name })

  await cards.first().getByRole('button', { name: 'Scoop options' }).click()
  await button(page, 'Report scoop').click()
  await button(dialog(/wrong with this scoop/), 'Spam or fake').click()
  await tap(button(dialog(/wrong with this scoop/), 'Send report'))

  await tap(button(dialog('Thank you!'), 'Block them'))
  await tap(button(dialog('Block @robot_riley?'), 'Block'))
  await expect(cards).toHaveCount(0)
  expect(await savedBlocks(robot)).toHaveLength(1)

  await tap(button(page, 'Profile'))
  await tap(button(page, 'Settings'))
  // Only for admins
  await expect(button(page, 'Reported content')).toHaveCount(0)
  await tap(button(page, 'Blocked people'))
  await tap(button(dialog('Blocked people'), 'Unblock'))
  await expect(dialog('Blocked people')).toContainText('You haven’t blocked anyone')
  await tap(button(dialog('Blocked people'), 'Close'))

  await tap(button(page, 'Feed'))
  await expect(cards.first()).toBeVisible()
})
