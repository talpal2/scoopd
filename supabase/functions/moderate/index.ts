// Deletes an account, or a scoop or comment that was reported, together with its
// photos. The app calls it with the member's own login. Who may do what is decided
// by the database (scripts/moderation/setup.sql), never here or in the app.
import { createClient } from 'npm:@supabase/supabase-js@2'
import nodemailer from 'npm:nodemailer@11.4.1'
import { accountDeletedEmail, type Email, removedEmail } from './emails.ts'

const PHOTOS = 'scoop-photos'
const FILES_PER_LIST = 100
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } }
)
const photos = supabase.storage.from(PHOTOS)

const answer = (status: number, body: unknown) => Response.json(body, { status, headers: CORS })

async function ok<T>(request: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  const { data, error } = await request
  if (error) throw error
  return data
}

/** Deletes every file in a folder whose name starts with `prefix`, and what's in folders inside it. */
async function deleteFiles(folder: string, prefix = '') {
  while (true) {
    const listed = await ok(photos.list(folder, { search: prefix, limit: FILES_PER_LIST }))
    const found = (listed ?? []).filter((file) => file.name.startsWith(prefix))
    if (!found.length) return
    // Folders have no id, and are gone once they're empty
    const folders = found.filter((file) => !file.id)
    for (const inner of folders) await deleteFiles(`${folder}/${inner.name}`)
    const paths = found.filter((file) => file.id).map((file) => `${folder}/${file.name}`)
    if (!paths.length) continue
    const removed = await ok(photos.remove(paths))
    if (!removed?.length) throw new Error('Photos could not be deleted')
  }
}

/** Who to email. Read before deleting, because the address goes along with the account. */
async function findPerson(id: string) {
  const { data } = await supabase.auth.admin.getUserById(id)
  const { data: profile } = await supabase
    .from('profiles').select('username, display_name').eq('id', id).maybeSingle()
  return {
    address: data?.user?.email ?? '',
    name: profile?.display_name || profile?.username || 'there',
  }
}

/**
 * Sends it from Scoop'd's own Gmail after the app has its answer. What was deleted stays
 * deleted if the email fails, so that's only noted in the function's logs.
 */
function sendLater(address: string, email: Email) {
  const user = Deno.env.get('GMAIL_ADDRESS')
  // Google shows the password with spaces in it
  const pass = Deno.env.get('GMAIL_APP_PASSWORD')?.replace(/\s/g, '')
  // Made-up members have example.com addresses, which would only bounce
  if (!address || address.endsWith('@example.com')) return
  if (!user || !pass) return console.error('No email sent: the Gmail secrets are missing')
  const gmail = nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass },
  })
  EdgeRuntime.waitUntil(
    gmail.sendMail({ from: { name: 'Scoop’d!', address: user }, to: address, ...email })
      .catch((err: Error) => console.error('No email sent:', err.message))
  )
}

async function deleteAccount(actor: string, target: string) {
  if (!(await ok(supabase.rpc('may_delete_account', { actor, target })))) return false
  const person = await findPerson(target)
  // Photos first: if that fails, the account is still there and it can be tried again
  await deleteFiles(target)
  await deleteFiles('avatars', `${target}-`)
  await ok(supabase.rpc('delete_account', { actor, target }))
  sendLater(person.address, accountDeletedEmail({ name: person.name, byAdmin: actor !== target }))
  return true
}

/** What the email says about it. Null if that can't be found, which never stops the removing. */
async function describeReported(reportId: string) {
  const { data: report, error } = await supabase
    .from('reports')
    .select(
      'checkin_id, comment_id, comments(body, check_ins(flavor_breakdown, flavors(name))), check_ins(comment, flavor_breakdown, flavors(name))'
    )
    .eq('id', reportId)
    .single()
  if (error) {
    console.error('No email sent:', error.message)
    return null
  }
  const isComment = Boolean(report.comment_id)
  const { data: reports } = await supabase
    .from('reports').select('note').eq('is_done', false)
    .eq(isComment ? 'comment_id' : 'checkin_id', report.comment_id ?? report.checkin_id)
  const scoop = isComment ? report.comments?.check_ins : report.check_ins
  return {
    isComment,
    words: isComment ? report.comments?.body : report.check_ins?.comment,
    flavor: scoop?.flavor_breakdown?.items?.[0]?.name ?? scoop?.flavors?.name,
    notes: (reports ?? []).map(({ note }) => note),
  }
}

async function removeReported(actor: string, reportId: string) {
  const [content] = await ok(supabase.rpc('reported_content', { actor, report_id: reportId }))
  if (!content) return false
  const person = await findPerson(content.author_id)
  const about = await describeReported(reportId)
  const path = content.photo_url?.split(`/${PHOTOS}/`)[1] ?? ''
  // Only the author's own files, in case the saved address points at someone else's.
  // An address the app didn't make is skipped, so it can't get in the way.
  if (path.startsWith(`${content.author_id}/`) && /^[\w/-]+\.jpg$/.test(path)) {
    const paths = [path]
    if (path.endsWith('-full.jpg')) paths.push(path.replace(/-full\.jpg$/, '-small.jpg'))
    await ok(photos.remove(paths))
  }
  await ok(supabase.rpc('remove_reported', { actor, report_id: reportId }))
  if (about && actor !== content.author_id) {
    sendLater(person.address, removedEmail({ ...about, name: person.name }))
  }
  return true
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  try {
    // Asks Supabase whether the login is real and still active
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '')
    const { data } = await supabase.auth.getUser(token)
    const actor = data?.user?.id
    if (!actor) return answer(401, { error: 'Log in first' })

    const { action, id } = await req.json().catch(() => ({}))
    if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) return answer(400, { error: 'Bad request' })

    let done
    if (action === 'delete-account') done = await deleteAccount(actor, id)
    else if (action === 'remove-reported') done = await removeReported(actor, id)
    else return answer(400, { error: 'Bad request' })
    return done ? answer(200, { done }) : answer(403, { error: 'Not allowed' })
  } catch (err) {
    console.error(err)
    return answer(500, { error: 'Failed' })
  }
})
