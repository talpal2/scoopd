import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { logIn, PRACTICE_URL, signedOut } from './practice.js'

// Made-up members of the practice database try things they shouldn't be able to
// do. Ava owns everything here. Ben is another member, who follows Ava without
// being followed back. Cleo and Ava follow each other, so Ava can tag Cleo. Dora is an
// admin, and Leo is there to be deleted: practice brings Leo back with the same login
// (scripts/moderation/practice-members.sql).
//
// The database often answers a blocked change with "0 rows changed" instead of
// an error, so the tests look at what is saved afterwards. Most also check that
// the owner can do the same thing, so a test can't pass just because it's broken.

const PHOTOS = 'scoop-photos'
const SHOP_ID = 'privacy-test-shop'
const DEVICE = 'https://fcm.googleapis.com/privacy-test'
const photo = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' })

let visitor, ava, ben, cleo, dora, shop, flavor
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
  for (const member of [ava, ben, cleo, dora].filter(Boolean)) {
    await ok(member.db.from('blocks').delete().eq('blocker_id', member.id))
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
  dora = await logIn('dora')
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
  for (const member of [ava, ben, cleo, dora].filter(Boolean)) {
    await member.db.auth.signOut({ scope: 'local' })
  }
})

describe('Without logging in', () => {
  test.each([
    'profiles', 'check_ins', 'comments', 'reactions', 'follows', 'check_in_tags', 'comment_tags', 'comment_reactions', 'check_in_mentions', 'user_badges',
    'want_to_scoop', 'makers', 'flavors', 'shop_directory', 'flavor_stats', 'user_tagged_scoop_stats',
    'reports', 'admins', 'blocks', 'notification_marks', 'push_preferences', 'push_subscriptions', 'push_recent',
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

describe('Scoop! reactions on comments', () => {
  const comment = (member) =>
    ok(
      member.db
        .from('comments')
        .insert({ checkin_id: scoop.id, user_id: member.id, body: 'Hi' })
        .select('id')
        .single()
    )
  const react = (member, commentId, name = member) =>
    member.db.from('comment_reactions').insert({ comment_id: commentId, user_id: name.id })
  const on = async (id) =>
    (await ok(ava.db.from('comment_reactions').select('user_id').eq('comment_id', id))).map(
      (row) => row.user_id
    )

  test('count once per member, in their own name only', async () => {
    const { id } = await comment(ava)
    await expectRefused(react(ben, id, cleo))
    await ok(react(ben, id))
    await expectRefused(react(ben, id))
    expect(await on(id)).toEqual([ben.id])
  })

  test('can be taken back, but only by whoever gave them', async () => {
    const { id } = await comment(ava)
    await ok(react(ben, id))
    await cleo.db.from('comment_reactions').delete().eq('comment_id', id)
    await ava.db.from('comment_reactions').delete().eq('comment_id', id)
    await cleo.db.from('comment_reactions').update({ user_id: cleo.id }).eq('comment_id', id)
    expect(await on(id)).toEqual([ben.id])

    await ok(ben.db.from('comment_reactions').delete().eq('comment_id', id))
    expect(await on(id)).toEqual([])
  })

  test("nobody can choose when one was given", async () => {
    const { id } = await comment(ava)
    await expectRefused(
      ben.db
        .from('comment_reactions')
        .insert({ comment_id: id, user_id: ben.id, created_at: '2030-01-01' })
    )
  })

  test('go away with the comment', async () => {
    const { id } = await comment(ava)
    await ok(react(ben, id))
    await ok(ava.db.from('comments').delete().eq('id', id))
    expect(await on(id)).toEqual([])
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

describe('Blocking', () => {
  const block = (member, other) =>
    ok(member.db.from('blocks').insert({ blocked_id: other.id }))
  const unblock = (member, other) =>
    ok(member.db.from('blocks').delete().eq('blocked_id', other.id))
  const follow = (member, other) =>
    member.db.from('follows').insert({ follower_id: member.id, following_id: other.id })
  const comment = (member, checkInId) =>
    member.db
      .from('comments')
      .insert({ checkin_id: checkInId, user_id: member.id, body: 'Hi' })
      .select()
      .single()

  afterEach(async () => {
    for (const member of [ava, ben, cleo, dora]) {
      await ok(member.db.from('blocks').delete().eq('blocker_id', member.id))
    }
    for (const [from, to] of [[ava, cleo], [cleo, ava], [ben, ava]]) {
      await ok(
        from.db
          .from('follows')
          .upsert({ follower_id: from.id, following_id: to.id }, { ignoreDuplicates: true })
      )
    }
  })

  test('hides both from each other everywhere, and from nobody else', async () => {
    const bens = await logScoop(ben)
    const cleos = await logScoop(cleo)
    for (const member of [ava, ben]) {
      await ok(comment(member, cleos.id))
      await ok(member.db.from('reactions').insert({ checkin_id: cleos.id, user_id: member.id }))
      await ok(
        member.db.from('user_badges').upsert(
          { user_id: member.id, badge_key: 'privacy-test', badge_id: 'privacy-test', name: 'Test', emoji: '🍦', category: 'Test' },
          { onConflict: 'user_id,badge_key' }
        )
      )
      await ok(member.db.from('want_to_scoop').insert({ shop_name: 'Privacy Test Shop' }))
      await ok(member.db.from('profiles').update({ want_to_scoop_public: true }).eq('id', member.id))
    }
    const places = [
      ['profiles', 'id'], ['check_ins', 'user_id'], ['comments', 'user_id'],
      ['reactions', 'user_id'], ['user_badges', 'user_id'], ['want_to_scoop', 'user_id'],
    ]
    const seen = async (viewer, other) => {
      const counts = {}
      for (const [table, column] of places) {
        const rows = await ok(viewer.db.from(table).select(column).eq(column, other.id).limit(1))
        counts[table] = rows.length
      }
      return counts
    }
    const everything = Object.fromEntries(places.map(([table]) => [table, 1]))
    const nothing = Object.fromEntries(places.map(([table]) => [table, 0]))
    expect(await seen(ava, ben)).toEqual(everything)

    await block(ava, ben)
    expect(await seen(ava, ben)).toEqual(nothing)
    expect(await seen(ben, ava)).toEqual(nothing)
    expect(await seen(cleo, ben)).toEqual(everything)
    expect(await seen(cleo, ava)).toEqual(everything)

    await unblock(ava, ben)
    expect(await seen(ava, ben)).toEqual(everything)
    expect(await seen(ben, ava)).toEqual(everything)
    await ok(ben.db.from('check_ins').delete().eq('id', bens.id))
  })

  test('hides tags and mentions of someone blocked', async () => {
    await ok(ava.db.from('check_ins').update({ comment: '@privacy_cleo' }).eq('id', scoop.id))
    await ok(
      ava.db.from('check_in_tags').insert({ checkin_id: scoop.id, tagged_user_id: cleo.id })
    )
    const words = await ok(
      ava.db
        .from('comments')
        .insert({ checkin_id: scoop.id, user_id: ava.id, body: 'Hi @privacy_cleo' })
        .select('id')
        .single()
    )
    const tags = async () => [
      ...(await ok(ava.db.from('check_in_tags').select('id').eq('checkin_id', scoop.id))),
      ...(await ok(ava.db.from('check_in_mentions').select('id').eq('checkin_id', scoop.id))),
      ...(await ok(ava.db.from('comment_tags').select('id').eq('comment_id', words.id))),
    ]
    expect(await tags()).toHaveLength(3)
    await block(ava, cleo)
    expect(await tags()).toEqual([])
  })

  test('hides their Scoop! on comments, and stops new ones on comments they cannot see', async () => {
    const react = (member, commentId) =>
      member.db.from('comment_reactions').insert({ comment_id: commentId, user_id: member.id })
    const reactedTo = async (viewer, commentId) =>
      (
        await ok(viewer.db.from('comment_reactions').select('user_id').eq('comment_id', commentId))
      ).map((row) => row.user_id)

    // On Cleo's scoop, which both can see
    const cleos = await logScoop(cleo)
    const cleosWords = await ok(comment(cleo, cleos.id))
    const avasWords = await ok(comment(ava, cleos.id))
    // On Ava's own scoop, where the words are Cleo's but the scoop is hidden from Ben
    const onAvas = await ok(comment(cleo, scoop.id))
    await ok(react(ben, cleosWords.id))

    await block(ava, ben)
    expect(await reactedTo(ava, cleosWords.id)).toEqual([])
    expect(await reactedTo(cleo, cleosWords.id)).toEqual([ben.id])
    await expectRefused(react(ben, avasWords.id))
    await expectRefused(react(ben, onAvas.id))
    await ok(react(cleo, avasWords.id))

    await unblock(ava, ben)
    expect(await reactedTo(ava, cleosWords.id)).toEqual([ben.id])
    await ok(react(ben, avasWords.id))
  })

  test('ends following both ways, and stops them from following, commenting or reacting', async () => {
    await block(ava, cleo)
    const between = await ok(
      ben.db.from('follows').select('follower_id').in('follower_id', [ava.id, cleo.id]).in('following_id', [ava.id, cleo.id])
    )
    expect(between).toEqual([])
    const cleos = await logScoop(cleo)
    for (const [member, other, otherScoop] of [[cleo, ava, scoop], [ava, cleo, cleos]]) {
      await expectRefused(follow(member, other))
      await expectRefused(comment(member, otherScoop.id))
      await expectRefused(
        member.db.from('reactions').insert({ checkin_id: otherScoop.id, user_id: member.id })
      )
    }
  })

  test('nobody can see who blocked them, or block and unblock in someone else\'s name', async () => {
    await block(ava, ben)
    expect(await ok(ava.db.from('blocks').select('blocked_id'))).toEqual([{ blocked_id: ben.id }])
    expect((await ok(ava.db.rpc('my_blocked_members'))).map((p) => p.id)).toEqual([ben.id])

    await expectNothingShown(ben.db.from('blocks').select())
    expect(await ok(ben.db.rpc('my_blocked_members'))).toEqual([])
    await expectRefused(ben.db.rpc('hidden_member_ids'))
    await expectRefused(ben.db.from('profiles').select('hidden_member_ids:id'))
    await expectRefused(visitor.rpc('hidden_member_ids'))
    await expectRefused(visitor.rpc('my_blocked_members'))

    await ben.db.from('blocks').delete().eq('blocked_id', ben.id)
    await expectRefused(
      ben.db.from('blocks').insert({ blocker_id: cleo.id, blocked_id: ava.id })
    )
    expect(await ok(ava.db.from('blocks').select('blocked_id'))).toEqual([{ blocked_id: ben.id }])
  })

  test('blocking an admin does not hide anything from the admin', async () => {
    await block(ava, dora)
    expect(await ok(dora.db.from('check_ins').select('id').eq('id', scoop.id))).toHaveLength(1)
    await expectNothingShown(ava.db.from('profiles').select().eq('id', dora.id))
  })
})

describe('Reports about scoops and comments, and what admins can do', () => {
  const reportScoop = (member, checkInId = scoop.id) =>
    member.db
      .from('reports')
      .insert({ kind: 'Reported scoop', checkin_id: checkInId, note: 'Spam or fake' })
  const waiting = async (checkInId) =>
    (await ok(dora.db.rpc('admin_reports'))).filter((r) => r.checkin_id === checkInId)
  const moderate = async (member, action, id) => {
    const { error } = await member.db.functions.invoke('moderate', { body: { action, id } })
    return error ? error.context.status : 200
  }

  test('only an admin is told they are one, and nobody can read or change the list', async () => {
    expect(await ok(dora.db.rpc('is_admin'))).toBe(true)
    expect(await ok(ben.db.rpc('is_admin'))).toBe(false)
    await expectRefused(visitor.rpc('is_admin'))
    for (const member of [ben, dora]) {
      await expectNothingShown(member.db.from('admins').select())
      await expectRefused(member.db.from('admins').insert({ user_id: ben.id }))
      await expectRefused(member.db.from('admins').update({ user_id: ben.id }).eq('user_id', dora.id))
      await expectRefused(member.db.from('admins').delete().eq('user_id', dora.id))
    }
    expect(await ok(ben.db.rpc('is_admin'))).toBe(false)
    expect(await ok(dora.db.rpc('is_admin'))).toBe(true)
  })

  test('a report reaches only admins, once per member, and says nothing to the author', async () => {
    await ok(reportScoop(ben))
    await expectRefused(reportScoop(ben))
    await ok(reportScoop(cleo))
    expect((await waiting(scoop.id)).map((r) => r.reporter).sort()).toEqual([
      'privacy_ben', 'privacy_cleo',
    ])
    for (const db of [ava.db, ben.db, visitor]) {
      await expectRefused(db.rpc('admin_reports'))
      await expectNothingShown(db.from('reports').select().limit(1))
    }
  })

  test('nobody can report what they cannot see, or mix up the kinds', async () => {
    await ok(ava.db.from('blocks').insert({ blocked_id: ben.id }))
    await expectRefused(reportScoop(ben))
    await ok(ava.db.from('blocks').delete().eq('blocked_id', ben.id))
    await expectRefused(
      ben.db.from('reports').insert({ kind: 'idea', note: 'x', checkin_id: scoop.id })
    )
    await expectRefused(ben.db.from('reports').insert({ kind: 'Reported scoop', note: 'x' }))
  })

  test('only an admin can keep a reported scoop, which closes its reports', async () => {
    await ok(reportScoop(ben))
    await ok(reportScoop(cleo))
    const [{ id }] = await waiting(scoop.id)
    await expectRefused(ava.db.rpc('admin_keep_reported', { report_id: id }))
    expect(await waiting(scoop.id)).toHaveLength(2)
    await ok(dora.db.rpc('admin_keep_reported', { report_id: id }))
    expect(await waiting(scoop.id)).toEqual([])
    expect(await saved('check_ins', scoop.id)).toBeTruthy()
  })

  test('only an admin can remove a reported scoop, and its photo goes too', async () => {
    const path = `${ava.id}/1-scoop-full.jpg`
    await ok(ava.db.storage.from(PHOTOS).upload(path, photo))
    await ok(
      ava.db
        .from('check_ins')
        .update({ photo_url: `${PRACTICE_URL}/storage/v1/object/public/${PHOTOS}/${path}` })
        .eq('id', scoop.id)
    )
    const photosLeft = () => ok(ava.db.storage.from(PHOTOS).list(ava.id, { search: '1-scoop' }))
    await ok(reportScoop(ben))
    const [{ id }] = await waiting(scoop.id)

    for (const member of [ava, ben]) expect(await moderate(member, 'remove-reported', id)).toBe(403)
    // A scoop nobody reported can't be removed, not even by an admin
    expect(await moderate(dora, 'remove-reported', scoop.id)).toBe(403)
    await dora.db.from('check_ins').delete().eq('id', scoop.id)
    expect(await saved('check_ins', scoop.id)).toBeTruthy()
    expect(await photosLeft()).toHaveLength(1)

    expect(await moderate(dora, 'remove-reported', id)).toBe(200)
    expect(await saved('check_ins', scoop.id)).toBeNull()
    expect(await photosLeft()).toEqual([])
  })

  test("removing a reported scoop never deletes another member's photo", async () => {
    const path = `${ava.id}/2-scoop.jpg`
    await ok(ava.db.storage.from(PHOTOS).upload(path, photo))
    const bens = await logScoop(ben, {
      photo_url: `${PRACTICE_URL}/storage/v1/object/public/${PHOTOS}/${path}`,
    })
    await ok(reportScoop(cleo, bens.id))
    const [{ id }] = await waiting(bens.id)
    expect(await moderate(dora, 'remove-reported', id)).toBe(200)
    expect(await saved('check_ins', bens.id)).toBeNull()
    expect(await ok(ava.db.storage.from(PHOTOS).list(ava.id, { search: '2-scoop' }))).toHaveLength(1)
  })

  test('removing a reported comment leaves the scoop alone', async () => {
    const comment = await ok(
      ben.db
        .from('comments')
        .insert({ checkin_id: scoop.id, user_id: ben.id, body: 'Rude' })
        .select()
        .single()
    )
    await ok(
      ava.db.from('reports').insert({ kind: 'Reported comment', comment_id: comment.id, note: 'Mean' })
    )
    const report = (await ok(dora.db.rpc('admin_reports'))).find((r) => r.comment_id === comment.id)
    expect(report).toMatchObject({ words: 'Rude', author_username: 'privacy_ben' })
    expect(await moderate(ava, 'remove-reported', report.id)).toBe(403)
    expect(await moderate(dora, 'remove-reported', report.id)).toBe(200)
    expect(await saved('comments', comment.id)).toBeNull()
    expect(await saved('check_ins', scoop.id)).toBeTruthy()
  })

  test('the functions behind it refuse everyone who calls them directly', async () => {
    for (const db of [visitor, ben.db, dora.db]) {
      const both = { actor: dora.id, target: ava.id }
      await expectRefused(db.rpc('may_delete_account', both))
      await expectRefused(db.rpc('delete_account', both))
      await expectRefused(db.rpc('reported_content', { actor: dora.id, report_id: scoop.id }))
      await expectRefused(db.rpc('remove_reported', { actor: dora.id, report_id: scoop.id }))
    }
    expect(await moderate({ db: visitor }, 'delete-account', ava.id)).toBe(401)
    expect(await saved('profiles', ava.id)).toBeTruthy()
  })
})

describe('Deleting an account', () => {
  const deleteAccount = async (member, id) => {
    const { error } = await member.db.functions.invoke('moderate', {
      body: { action: 'delete-account', id },
    })
    return error ? error.context.status : 200
  }
  const followsOf = (id) => ok(ava.db.from('follows').select('follower_id').eq('follower_id', id).eq('following_id', ava.id))

  /** Logs in as Leo, with a scoop, a photo, a profile picture and a comment for Ava. */
  async function getLeo() {
    const leo = await logIn('leo')
    await ok(leo.db.from('profiles').update({ bio: 'Here for now' }).eq('id', leo.id))
    const leos = await logScoop(leo)
    const comment = await ok(
      leo.db.from('comments').insert({ checkin_id: scoop.id, user_id: leo.id, body: 'Bye' }).select().single()
    )
    await ok(leo.db.from('follows').upsert({ follower_id: leo.id, following_id: ava.id }, { ignoreDuplicates: true }))
    for (const path of [`${leo.id}/mine.jpg`, `${leo.id}/inside/deep.jpg`, `avatars/${leo.id}-mine.jpg`]) {
      await ok(leo.db.storage.from(PHOTOS).upload(path, photo))
    }
    return { ...leo, scoopId: leos.id, commentId: comment.id }
  }

  /** Practice brings Leo back at once, so what shows it worked is that nothing else is left. */
  async function expectGone(leo) {
    expect(await saved('check_ins', leo.scoopId)).toBeNull()
    expect(await saved('comments', leo.commentId)).toBeNull()
    expect(await followsOf(leo.id)).toEqual([])
    expect((await leo.db.auth.getUser()).error, 'the old login should have ended').toBeTruthy()
    const back = await logIn('leo')
    const profile = await ok(back.db.from('profiles').select('bio').eq('id', back.id).single())
    expect(profile.bio).toBeNull()
    for (const [folder, search] of [[leo.id, ''], ['avatars', leo.id]]) {
      expect(await ok(back.db.storage.from(PHOTOS).list(folder, { search }))).toEqual([])
    }
    // The scoop Leo commented on belongs to Ava, so it stays
    expect(await saved('check_ins', scoop.id)).toBeTruthy()
  }

  test("nobody can delete someone else's account, and nobody can delete an admin's", async () => {
    for (const other of [ava, dora]) expect(await deleteAccount(ben, other.id)).toBe(403)
    expect(await deleteAccount(dora, dora.id)).toBe(403)
    for (const id of [ava.id, dora.id]) expect(await saved('profiles', id)).toBeTruthy()
  })

  test('a member can delete their own, with everything in it', async () => {
    const leo = await getLeo()
    expect(await deleteAccount(ben, leo.id)).toBe(403)
    expect(await saved('check_ins', leo.scoopId)).toBeTruthy()
    expect(await deleteAccount(leo, leo.id)).toBe(200)
    await expectGone(leo)
  })

  test("an admin can delete a member's", async () => {
    const leo = await getLeo()
    expect(await deleteAccount(dora, leo.id)).toBe(200)
    await expectGone(leo)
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
