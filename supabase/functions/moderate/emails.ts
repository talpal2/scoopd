// What people are told by email when something of theirs is deleted.
// Plain text on purpose, so nothing someone typed can turn into a link or a picture.

// The choices on the report card (ReportContentDialog). Only these are repeated to the
// author: what a reporter typed themselves could give away who they are.
const REASONS = ['Mean or bullying', 'Spam or fake', 'Sexual or violent']

const SIGN_OFF = '\n\nIf you think this is a mistake, reply to this email.\n\nScoop’d!'

export type Email = { subject: string; text: string }

/** `notes` are the reports about it, `words` the comment or the scoop's own comment. */
export function removedEmail(
  { isComment, name, words, flavor, notes }: {
    isComment: boolean
    name: string
    words?: string | null
    flavor?: string | null
    notes: (string | null)[]
  }
): Email {
  const thing = isComment ? 'comment' : 'scoop'
  const reasons = REASONS.filter((reason) =>
    notes.some((note) => note === reason || note?.startsWith(`${reason}: `))
  )
  const lines = [
    `Hi ${name},`,
    `A member reported your ${thing}${flavor ? ` ${isComment ? 'on' : 'of'} ${flavor}` : ''}, and an admin removed it from Scoop’d!`,
  ]
  if (words) lines.push(`It said: “${words}”`)
  if (reasons.length) lines.push(`Reported as: ${reasons.join(', ')}.`)
  lines.push('You still have your account and everything else you’ve logged.')
  return { subject: `Your ${thing} was removed from Scoop’d!`, text: lines.join('\n\n') + SIGN_OFF }
}

export function accountDeletedEmail({ name, byAdmin }: { name: string; byAdmin: boolean }): Email {
  const what = 'Your profile, scoops, photos, comments and badges are gone from the app. Our private backups can keep a copy for up to a year.'
  return byAdmin
    ? {
        subject: 'Your Scoop’d! account was deleted',
        text: `Hi ${name},\n\nAn admin deleted your Scoop’d! account. ${what}${SIGN_OFF}`,
      }
    : {
        subject: 'Your Scoop’d! account is deleted',
        text: `Hi ${name},\n\nYou deleted your Scoop’d! account. ${what}\n\nIf this wasn’t you, reply to this email.\n\nThanks for all the scoops!\nScoop’d!`,
      }
}
