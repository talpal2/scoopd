// Sends one notification to every device a member turned notifications on for.
// Called by the database (scripts/push/setup.sql), never by the app.
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const CONTACT = 'https://scoopd-mu.vercel.app'
const KEEP_TRYING_SECONDS = 24 * 60 * 60

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } }
)

async function loadKeys() {
  const { data, error } = await supabase.rpc('get_push_keys')
  if (error) throw error
  return data ?? {}
}

function isSame(a: string, b: string) {
  const encoder = new TextEncoder()
  const [x, y] = [encoder.encode(a), encoder.encode(b)]
  if (x.length !== y.length) return false
  let difference = 0
  for (let i = 0; i < x.length; i++) difference |= x[i] ^ y[i]
  return difference === 0
}

Deno.serve(async (req) => {
  try {
    let keys = await loadKeys()
    if (!keys.push_caller_secret || !isSame(req.headers.get('x-push-secret') ?? '', keys.push_caller_secret)) {
      return new Response('Not allowed', { status: 401 })
    }

    if (!keys.push_public_key) {
      const made = webpush.generateVAPIDKeys()
      const { error } = await supabase.rpc('save_push_keys', {
        p_public: made.publicKey,
        p_private: made.privateKey,
      })
      if (error) throw error
      keys = await loadKeys()
    }

    const { user_id: userId, message } = await req.json()
    if (!userId || !message) return Response.json({ ready: true })

    const { data: devices, error } = await supabase
      .from('push_subscriptions')
      .select('endpoint, p256dh, auth')
      .eq('user_id', userId)
    if (error) throw error

    const results = await Promise.all(
      devices.map(async (device) => {
        try {
          const request = webpush.generateRequestDetails(
            { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
            JSON.stringify(message),
            {
              vapidDetails: {
                subject: CONTACT,
                publicKey: keys.push_public_key,
                privateKey: keys.push_private_key,
              },
              TTL: KEEP_TRYING_SECONDS,
              urgency: 'high',
            }
          )
          const res = await fetch(request.endpoint, {
            method: request.method,
            headers: request.headers as Record<string, string>,
            body: request.body,
          })
          // The device turned notifications off or removed the app
          if (res.status === 404 || res.status === 410) {
            await supabase.from('push_subscriptions').delete().eq('endpoint', device.endpoint)
          } else if (!res.ok) {
            console.error('Push service refused', res.status, await res.text())
          }
          return res.status
        } catch (err) {
          console.error('Push failed', err)
          return 0
        }
      })
    )
    return Response.json({ results })
  } catch (err) {
    console.error(err)
    return new Response('Failed', { status: 500 })
  }
})
