import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { logIn, PRACTICE_URL, signedOut } from './practice.js'

// Made-up members of the practice database try things they shouldn't be able to
// do. Ava owns everything here. Ben is another member, who follows Ava without
// being followed back. Cleo and Ava follow each other, so Ava can tag Cleo.
//
// The database often answers a blocked change with "0 rows changed" instead of
// an error, so the tests look at what is saved afterwards. Most also check that
// the owner can do the same thing, so a test can't pass just because it's broken.

const PHOTOS = 'scoop-photos'
const SHOP_ID = 'privacy-test-shop'
const DEVICE = 'https://fcm.googleapis.com/privacy-test'
const photo = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' })

let visitor, ava, ben, cleo, shop, flavor
let scoop

/** The answer's data. Stops the test if a step that should work didn't. */
async function ok(request) {
  const { data, error } = await request
  if (error) throw new Error(`A step that should work failed: ${error.message}`)
  return data
}

async function expectRefused(request) {
  const { error } = await request
  expect(error, 'this should have been refused').toBeTruthy()
}

/** No rows came back, whether the database refused or found nothing to show. */
async function expectNothingShown(request) {
  const { data } = await request
  expect(data ?? []).toEqual([])
}

const saved = (table, id) => ok(ava.db.from(table).select().eq('id', id).maybeSingle())

const logScoop = (member, details) =>
  ok(
    member.db
      .from('check_ins')
      .insert({ user_id: member.id, flavor_id: flavor.id, rating: 4, comment: 'Mine', ...details })
      .select()
      .single()
  )

async function cleanUp() {
  for (const member of [ava, ben, cleo].filter(Boolean)) {
    // Comments, reactions and tags go with their scoop
    await ok(member.db.from('check_ins').delete().eq('user_id', member.id))
    await ok(member.db.from('want_to_scoop').delete().eq('user_id', member.id))
    await ok(member.db.from('profiles').update({ want_to_scoop_public: false }).eq('id', member.id))
    await ok(member.db.from('notification_marks').delete().eq('user_id', member.id))
    await ok(member.db.from('push_subscriptions').delete().eq('user_id', member.id))
    for (const [folder, prefix] of [[member.id, ''], ['avatars', member.id]]) {
      const files = await ok(member.db.storage.from(PHOTOS).list(folder, { search: prefix }))
      if (files.length) {
        await ok(member.db.storage.from(PHOTOS).remove(files.map((file) => `${folder}/${file.name}`)))
      }
    }
  }
}

beforeAll(async () => {
  visitor = signedOut()
  ava = await logIn('ava')
  ben = await logIn('ben')
  cleo = await logIn('cleo')
  await cleanUp()

  for (const [from, to] of [[ava, cleo], [cleo, ava], [ben, ava]]) {
    await ok(
      from.db
        .from('follows')
        .upsert({ follower_id: from.id, following_id: to.id }, { ignoreDuplicates: true })
    )
  }
  await ok(ava.db.from('follows').delete().eq('follower_id', ava.id).eq('following_id', ben.id))

  // One made-up shop, kept between runs because members can't delete shops
  const findShop = () => ava.db.from('makers').select().eq('osm_id', SHOP_ID).maybeSingle()
  shop = await ok(findShop())
  if (!shop) {
    await ok(
      ava.db.from('makers').insert({
        name: 'Privacy Test Shop',
        type: 'parlor',
        address: '1 Practice St, Testville',
        osm_id: SHOP_ID,
        created_by: ava.id,
      })
    )
    shop = await ok(findShop())
  }
  const findFlavor = () =>
    ava.db.from('flavors').select().eq('maker_id', shop.id).order('id').limit(1).maybeSingle()
  flavor = await ok(findFlavor())
  if (!flavor) {
    await ok(
      ava.db.from('flavors').insert({ maker_id: shop.id, name: 'Test Vanilla', created_by: ava.id })
    )
    flavor = await ok(findFlavor())
  }
})

beforeEach(async () => {
  scoop = await logScoop(ava)
})

afterAll(async () => {
  await cleanUp()
  for (const member of [ava, ben, cleo].filter(Boolean)) {
    await member.db.auth.signOut({ scope: 'local' })
  }
})

describe('Without logging in', () => {
  test.each([
    'profiles', 'check_ins', 'comments', 'reactions', 'follows', 'check_in_tags', 'comment_tags', 'check_in_mentions', 'user_badges',
    'want_to_scoop', 'makers', 'flavors', 'shop_directory', 'flavor_stats', 'user_tagged_scoop_stats',
    'reports', 'notification_marks', 'push_preferences', 'push_subscriptions', 'push_recent',
  ])('nobody can read %s', async (table) => {
    await expectNothingShown(visitor.from(table).select().limit(1))
  })

  test('nobody can add, change or delete a scoop', async () => {
    await expectRefused(
      visitor.from('check_ins').insert({ user_id: ava.id, flavor_id: flavor.id, rating: 1 })
    )
    await visitor.from('check_ins').update({ comment: 'Changed' }).eq('id', scoop.id)
    await visitor.from('check_ins').delete().eq('id', scoop.id)
    expect(await saved('check_ins', scoop.id)).toEqual(scoop)
  })

  test('nobody can add or list photos', async () => {
    await expectRefused(visitor.storage.from(PHOTOS).upload(`${ava.id}/visitor.jpg`, photo))
    await ok(ava.db.storage.from(PHOTOS).upload(`${ava.id}/list.jpg`, photo, { upsert: true }))
    await expectNothingShown(visitor.storage.from(PHOTOS).list(ava.id))
  })

  test('asking if a username is taken gives only yes or no', async () => {
    expect(await ok(visitor.rpc('is_username_taken', { wanted: 'privacy_ava' }))).toBe(true)
    expect(await ok(visitor.rpc('is_username_taken', { wanted: 'privacy_nobody' }))).toBe(false)
  })
})

describe("Another member's scoops", () => {
  test('can be read, because the feed is shared', async () => {
    expect(await ok(ben.db.from('check_ins').select().eq('id', scoop.id))).toEqual([scoop])
  })

  test("can't be changed", async () => {
    await ben.db.from('check_ins').update({ comment: 'Changed', rating: 1 }).eq('id', scoop.id)
    expect(await saved('check_ins', scoop.id)).toEqual(scoop)

    await ok(ava.db.from('check_ins').update({ comment: 'Still mine' }).eq('id', scoop.id))
    expect((await saved('check_ins', scoop.id)).comment).toBe('Still mine')
  })

  test("can't be deleted", async () => {
    await ben.db.from('check_ins').delete().eq('id', scoop.id)
    expect(await saved('check_ins', scoop.id)).toEqual(scoop)

    await ok(ava.db.from('check_ins').delete().eq('id', scoop.id))
    expect(await saved('check_ins', scoop.id)).toBeNull()
  })

  test("can't be logged in their name", async () => {
    await expectRefused(
      ben.db.from('check_ins').insert({ user_id: ava.id, flavor_id: flavor.id, rating: 1 })
    )
    const bens = await logScoop(ben)
    await expectRefused(ben.db.from('check_ins').update({ user_id: ava.id }).eq('id', bens.id))
  })
})

describe('Comments and Scoop! reactions', () => {
  test("another member's comment can't be changed or deleted", async () => {
    const comment = await ok(
      ava.db
        .from('comments')
        .insert({ checkin_id: scoop.id, user_id: ava.id, body: 'My comment' })
        .select()
        .single()
    )
    await ben.db.from('comments').update({ body: 'Changed' }).eq('id', comment.id)
    await ben.db.from('comments').delete().eq('id', comment.id)
    expect(await saved('comments', comment.id)).toEqual(comment)

    await ok(ava.db.from('comments').delete().eq('id', comment.id))
    expect(await saved('comments', comment.id)).toBeNull()
  })

  test("nobody can comment in someone else's name", async () => {
    await expectRefused(
      ben.db.from('comments').insert({ checkin_id: scoop.id, user_id: ava.id, body: 'Not Ava' })
    )
    await ok(
      ben.db.from('comments').insert({ checkin_id: scoop.id, user_id: ben.id, body: 'From Ben' })
    )
  })

  test("nobody can react in someone else's name or remove their reaction", async () => {
    await expectRefused(
      ben.db.from('reactions').insert({ checkin_id: scoop.id, user_id: cleo.id })
    )
    const reaction = await ok(
      ava.db.from('reactions').insert({ checkin_id: scoop.id, user_id: ava.id }).select().single()
    )
    await ben.db.from('reactions').delete().eq('id', reaction.id)
    expect(await saved('reactions', reaction.id)).toEqual(reaction)
  })
})

describe('Tags', () => {
  const tag = (member, checkInId, taggedId) =>
    member.db.from('check_in_tags').insert({ checkin_id: checkInId, tagged_user_id: taggedId })
  const tagsOn = (id) =>
    ok(ava.db.from('check_in_tags').select('tagged_user_id').eq('checkin_id', id))

  test("nobody can add tags to someone else's scoop", async () => {
    await expectRefused(tag(cleo, scoop.id, ava.id))
    await expectRefused(tag(cleo, scoop.id, cleo.id))
    await expectRefused(tag(ben, scoop.id, cleo.id))
  })

  test('nobody can tag a member who does not follow them back', async () => {
    const bens = await logScoop(ben)
    await expectRefused(tag(ben, bens.id, ava.id))
    await expectRefused(tag(ava, scoop.id, ben.id))
  })

  test('only the owner and the tagged member can remove a tag', async () => {
    await ok(tag(ava, scoop.id, cleo.id))
    await ben.db.from('check_in_tags').delete().eq('checkin_id', scoop.id)
    expect(await tagsOn(scoop.id)).toEqual([{ tagged_user_id: cleo.id }])

    await ok(cleo.db.from('check_in_tags').delete().eq('checkin_id', scoop.id))
    expect(await tagsOn(scoop.id)).toEqual([])
  })
})

describe('Tags in comments', () => {
  const comment = (member, body) =>
    ok(
      member.db
        .from('comments')
        .insert({ checkin_id: scoop.id, user_id: member.id, body })
        .select('id')
        .single()
    )
  const tagsOn = (id) =>
    ok(ava.db.from('comment_tags').select('tagged_user_id, username').eq('comment_id', id))

  test('tag only people who follow each other', async () => {
    const avas = await comment(ava, 'Try this @privacy_cleo, @privacy_ben and @privacy_ava')
    expect(await tagsOn(avas.id)).toEqual([{ tagged_user_id: cleo.id, username: 'privacy_cleo' }])

    const bens = await comment(ben, '@privacy_ava @privacy_cleo')
    expect(await tagsOn(bens.id)).toEqual([])
  })

  test("nobody can add, change or remove a tag, whatever the comment's words are", async () => {
    const { id } = await comment(ava, 'Hello @privacy_cleo')
    await expectRefused(
      ava.db
        .from('comment_tags')
        .insert({ comment_id: id, tagged_user_id: ben.id, username: 'privacy_ben' })
    )
    await ben.db.from('comment_tags').update({ username: 'changed' }).eq('comment_id', id)
    await ben.db.from('comment_tags').delete().eq('comment_id', id)
    expect(await tagsOn(id)).toEqual([{ tagged_user_id: cleo.id, username: 'privacy_cleo' }])
  })

  test('go away with the comment', async () => {
    const { id } = await comment(ava, 'Hello @privacy_cleo')
    await ok(ava.db.from('comments').delete().eq('id', id))
    expect(await tagsOn(id)).toEqual([])
  })
})

describe("Mentions in a scoop's own comment", () => {
  const mentionsIn = (id) =>
    ok(ava.db.from('check_in_mentions').select('id, username').eq('checkin_id', id))
  const names = async (id) => (await mentionsIn(id)).map((mention) => mention.username)

  test('mention only people who follow each other, and never tag them', async () => {
    const avas = await logScoop(ava, { comment: 'For @privacy_cleo, @privacy_ben, @privacy_ava' })
    expect(await names(avas.id)).toEqual(['privacy_cleo'])
    expect(await ok(ava.db.from('check_in_tags').select().eq('checkin_id', avas.id))).toEqual([])

    const bens = await logScoop(ben, { comment: '@privacy_ava @privacy_cleo' })
    expect(await names(bens.id)).toEqual([])
  })

  test('follow the comment when it is edited', async () => {
    const edit = (changes) => ok(ava.db.from('check_ins').update(changes).eq('id', scoop.id))
    await edit({ comment: 'Hi @privacy_cleo' })
    const [first] = await mentionsIn(scoop.id)
    await edit({ comment: 'Hello again @privacy_cleo', rating: 3 })
    // The same one as before, so she isn't notified twice
    expect(await mentionsIn(scoop.id)).toEqual([first])
    await edit({ comment: 'Hello' })
    expect(await names(scoop.id)).toEqual([])
    await edit({ comment: 'Hi @privacy_cleo' })
    await edit({ comment: null })
    expect(await names(scoop.id)).toEqual([])
  })

  test('nobody can add, change or remove one directly', async () => {
    await ok(ava.db.from('check_ins').update({ comment: '@privacy_cleo' }).eq('id', scoop.id))
    await expectRefused(
      ava.db
        .from('check_in_mentions')
        .insert({ checkin_id: scoop.id, tagged_user_id: ben.id, username: 'privacy_ben' })
    )
    await ben.db.from('check_in_mentions').update({ username: 'x' }).eq('checkin_id', scoop.id)
    await ben.db.from('check_in_mentions').delete().eq('checkin_id', scoop.id)
    expect(await names(scoop.id)).toEqual(['privacy_cleo'])
  })
})

describe('Profiles, follows and badges', () => {
  test("another member's profile can't be changed", async () => {
    const bio = `Ava's own words, ${Date.now()}`
    await ok(ava.db.from('profiles').update({ bio }).eq('id', ava.id))
    await ben.db.from('profiles').update({ bio: 'Changed' }).eq('id', ava.id)
    expect((await saved('profiles', ava.id)).bio).toBe(bio)
  })

  test("profiles don't show email addresses", async () => {
    const [profile] = await ok(ben.db.from('profiles').select().eq('id', ava.id))
    expect(profile.username).toBe('privacy_ava')
    expect(JSON.stringify(profile)).not.toContain('@')
    await expectRefused(ben.db.schema('auth').from('users').select('email').limit(1))
  })

  test("nobody can follow or unfollow in someone else's name", async () => {
    await expectRefused(
      ben.db.from('follows').insert({ follower_id: ava.id, following_id: ben.id })
    )
    await ben.db.from('follows').delete().eq('follower_id', cleo.id).eq('following_id', ava.id)
    expect(
      await ok(
        ava.db.from('follows').select('follower_id').eq('follower_id', cleo.id).eq('following_id', ava.id)
      )
    ).toHaveLength(1)
  })

  test("nobody can give, change or remove another member's badges", async () => {
    const badge = {
      badge_key: 'privacy-test', badge_id: 'privacy-test', name: 'Test', emoji: '🍦', category: 'Test',
    }
    await ok(
      ava.db
        .from('user_badges')
        .upsert({ ...badge, user_id: ava.id }, { onConflict: 'user_id,badge_key' })
    )
    await expectRefused(
      ben.db.from('user_badges').insert({ ...badge, badge_key: 'from-ben', user_id: ava.id })
    )
    await ben.db.from('user_badges').update({ name: 'Changed' }).eq('user_id', ava.id)
    await ben.db.from('user_badges').delete().eq('user_id', ava.id)
    expect(
      await ok(ava.db.from('user_badges').select('name').eq('user_id', ava.id))
    ).toEqual([{ name: 'Test' }])
  })
})

describe('What only one person should see', () => {
  test('members can send reports but never read them', async () => {
    // Adds one report to the practice database each run. Members can't remove it.
    await ok(ava.db.from('reports').insert({ kind: 'idea', note: 'Privacy test' }))
    await expectNothingShown(ava.db.from('reports').select().limit(1))
    await expectNothingShown(ben.db.from('reports').select().limit(1))
    await expectRefused(
      ben.db.from('reports').insert({ user_id: ava.id, kind: 'idea', note: 'Not from Ava' })
    )
  })

  test('which notifications someone read is private', async () => {
    const mark = { user_id: ava.id, notification_id: 'privacy-test' }
    await ok(ava.db.from('notification_marks').upsert(mark))
    const own = await ok(ava.db.from('notification_marks').select('notification_id'))
    expect(own).toEqual([{ notification_id: 'privacy-test' }])

    await expectNothingShown(ben.db.from('notification_marks').select().eq('user_id', ava.id))
    await expectRefused(
      ben.db.from('notification_marks').insert({ ...mark, notification_id: 'from-ben' })
    )
  })

  test('notification choices are private', async () => {
    await ok(ava.db.from('push_preferences').upsert({ user_id: ava.id, comments: true }))
    expect(await ok(ava.db.from('push_preferences').select('user_id'))).toEqual([{ user_id: ava.id }])

    await expectNothingShown(ben.db.from('push_preferences').select().eq('user_id', ava.id))
    await ben.db.from('push_preferences').update({ comments: false }).eq('user_id', ava.id)
    expect(await ok(ava.db.from('push_preferences').select('comments'))).toEqual([{ comments: true }])
  })

  test('the devices that get notifications are private', async () => {
    await ok(
      ava.db.rpc('save_push_subscription', { p_endpoint: DEVICE, p_p256dh: 'test', p_auth: 'test' })
    )
    const devices = () => ok(ava.db.from('push_subscriptions').select('endpoint, user_id'))
    expect(await devices()).toEqual([{ endpoint: DEVICE, user_id: ava.id }])

    await expectNothingShown(ben.db.from('push_subscriptions').select().eq('user_id', ava.id))
    await ben.db.from('push_subscriptions').delete().eq('user_id', ava.id)
    expect(await devices()).toHaveLength(1)
    await ok(ava.db.from('push_subscriptions').delete().eq('user_id', ava.id))
  })

  test('nobody can read the notification keys or send notifications themselves', async () => {
    await expectNothingShown(ava.db.from('push_recent').select().limit(1))
    for (const db of [visitor, ava.db]) {
      await expectRefused(db.rpc('get_push_keys'))
      await expectRefused(db.rpc('save_push_keys', { p_public: 'x', p_private: 'x' }))
    }
    const res = await fetch(`${PRACTICE_URL}/functions/v1/send-push`, {
      method: 'POST',
      body: JSON.stringify({ user_id: ava.id, message: { title: 'Not real' } }),
    })
    expect(res.status).toBe(401)
  })
})

describe('Want to Scoop lists', () => {
  const share = (isPublic) =>
    ok(ava.db.from('profiles').update({ want_to_scoop_public: isPublic }).eq('id', ava.id))
  const listOf = (member) =>
    ok(member.db.from('want_to_scoop').select().eq('user_id', ava.id).order('id'))
  let want

  beforeEach(async () => {
    await ok(ava.db.from('want_to_scoop').delete().eq('user_id', ava.id))
    want = await ok(
      ava.db
        .from('want_to_scoop')
        .insert({ shop_name: 'Privacy Test Shop', flavor_name: 'Test Vanilla' })
        .select()
        .single()
    )
  })

  test('a list starts private, and only its owner can read it', async () => {
    const { want_to_scoop_public: isPublic } = await saved('profiles', ava.id)
    expect(isPublic).toBe(false)
    expect(await listOf(ava)).toEqual([want])
    // Cleo and Ava follow each other, which makes no difference
    for (const member of [ben, cleo]) expect(await listOf(member)).toEqual([])
  })

  test('a public list can be read by members, until it is private again', async () => {
    await share(true)
    expect(await listOf(ben)).toEqual([want])
    await expectNothingShown(visitor.from('want_to_scoop').select().limit(1))
    await share(false)
    expect(await listOf(ben)).toEqual([])
  })

  test("nobody can make another member's list public", async () => {
    await ben.db.from('profiles').update({ want_to_scoop_public: true }).eq('id', ava.id)
    expect((await saved('profiles', ava.id)).want_to_scoop_public).toBe(false)
  })

  test("nobody can add to, change or remove from another member's list, even a public one", async () => {
    await share(true)
    await expectRefused(
      ben.db.from('want_to_scoop').insert({ user_id: ava.id, shop_name: 'From Ben' })
    )
    await ben.db.from('want_to_scoop').update({ shop_name: 'Changed' }).eq('id', want.id)
    await ben.db.from('want_to_scoop').delete().eq('id', want.id)
    expect(await listOf(ava)).toEqual([want])

    await ok(ava.db.from('want_to_scoop').delete().eq('id', want.id))
    expect(await listOf(ava)).toEqual([])
    await share(false)
  })
})

describe('Photos', () => {
  test.each([
    ['scoop photo', () => [ava.id, 'mine.jpg']],
    ['profile picture', () => ['avatars', `${ava.id}-mine.jpg`]],
  ])("another member's %s can't be listed, replaced or deleted", async (_kind, where) => {
    const [folder, file] = where()
    const path = `${folder}/${file}`
    const list = (db) => db.storage.from(PHOTOS).list(folder, { search: file })
    await ok(ava.db.storage.from(PHOTOS).upload(path, photo))
    const [before] = await ok(list(ava.db))

    await expectNothingShown(list(ben.db))
    await expectRefused(ben.db.storage.from(PHOTOS).upload(path, photo, { upsert: true }))
    await ben.db.storage.from(PHOTOS).remove([path])
    expect(await ok(list(ava.db))).toEqual([before])

    await ok(ava.db.storage.from(PHOTOS).remove([path]))
    expect(await ok(list(ava.db))).toEqual([])
  })

  test("nobody can add a photo to another member's folder", async () => {
    await expectRefused(ben.db.storage.from(PHOTOS).upload(`${ava.id}/from-ben.jpg`, photo))
    await expectRefused(
      ben.db.storage.from(PHOTOS).upload(`avatars/${ava.id}-from-ben.jpg`, photo)
    )
  })
})

describe('Shops and flavors everyone shares', () => {
  // After the tests that log scoops, which need the shop
  test("members can't change or delete a shop or flavor", async () => {
    for (const [table, row] of [['makers', shop], ['flavors', flavor]]) {
      await ben.db.from(table).update({ name: 'Changed' }).eq('id', row.id)
      await ben.db.from(table).delete().eq('id', row.id)
      expect(await saved(table, row.id)).toEqual(row)
    }
  })

  test("members can't add to the US shop list", async () => {
    await expectRefused(
      ben.db.from('shop_directory').insert({
        id: 'privacy-test', name: 'Fake', street: '1 A St', city: 'A', state: 'TX',
        lat: 0, lng: 0, search_text: 'fake',
      })
    )
  })
})

// Last, because a deleted profile would make every test after it fail too. If this
// ever fails, fix the rule, then bring Ava back in the practice database's SQL Editor:
//   insert into profiles (id, username, display_name)
//   select id, 'privacy_ava', 'Privacy Ava' from auth.users where email = 'privacy_ava@example.com';
test("nobody can delete another member's profile", async () => {
  await visitor.from('profiles').delete().eq('id', ava.id)
  await ben.db.from('profiles').delete().eq('id', ava.id)
  expect(await saved('profiles', ava.id)).toBeTruthy()
})
