import { useCallback, useState } from 'react'
import CardDialog from './CardDialog'

/**
 * The round picture at the top of a profile. Tapping it shows the whole picture, larger,
 * in a pop-up. Without a picture it's the person's initial, which has nothing to open.
 */
export default function ProfilePicture({ url, name, username, initial, canOpen = true }) {
  const [isOpen, setIsOpen] = useState(false)
  const close = useCallback(() => setIsOpen(false), [])

  if (!url) {
    return (
      <div className="w-16 h-16 rounded-full bg-pink-100 text-pink-800 font-bold text-xl flex items-center justify-center">
        {initial}
      </div>
    )
  }

  const picture = <img src={url} alt={name} className="w-16 h-16 rounded-full object-cover" />
  if (!canOpen) return picture

  return (
    <>
      <button
        type="button"
        aria-label={`See ${name}'s profile picture`}
        onClick={() => setIsOpen(true)}
        className="block cursor-zoom-in rounded-full"
      >
        {picture}
      </button>

      {isOpen && (
        <CardDialog
          title={name}
          subtitle={
            username && name !== `@${username}` ? (
              <p className="truncate text-sm text-muted">@{username}</p>
            ) : null
          }
          onClose={close}
        >
          <img
            src={url}
            alt={`${name}'s profile picture`}
            className="mx-auto max-h-[60dvh] max-w-full rounded-2xl"
          />
        </CardDialog>
      )}
    </>
  )
}
