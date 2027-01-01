import { useEffect, useState } from 'react'
import CardDialog from './CardDialog'
import { PersonRow } from './PersonRow'
import { loadBlockedMembers, unblockMember } from '../lib/moderation'

/** Who you've blocked, from the settings gear, with a button to undo each. */
export default function BlockedPeople({ onUnblocked, onClose }) {
  const [people, setPeople] = useState(null) // Null until loaded
  const [busyId, setBusyId] = useState(null)
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    let active = true
    loadBlockedMembers().then(
      (loaded) => active && setPeople(loaded),
      () => active && setErrorMsg('Couldn’t load this list. Close it and try again.')
    )
    return () => {
      active = false
    }
  }, [])

  async function unblock(id) {
    setBusyId(id)
    setErrorMsg('')
    try {
      await unblockMember(id)
      setPeople((prev) => prev.filter((person) => person.id !== id))
      onUnblocked()
    } catch {
      setErrorMsg('That didn’t work. Check your connection and try again.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <CardDialog title="Blocked people" onClose={onClose}>
      {errorMsg && (
        <p role="alert" className="notice-error">
          {errorMsg}
        </p>
      )}
      {!people && !errorMsg && <p className="text-sm text-muted">Loading...</p>}
      {people?.length === 0 && (
        <p className="text-[15px] leading-snug text-muted">You haven’t blocked anyone.</p>
      )}
      {people?.length > 0 && (
        <>
          <ul className="divide-y divide-line">
            {people.map((person) => (
              <PersonRow key={person.id} person={person}>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => unblock(person.id)}
                  className="chip"
                >
                  Unblock
                </button>
              </PersonRow>
            ))}
          </ul>
          <p className="text-[13px] leading-snug text-muted">
            Unblocking doesn’t follow them again. You can do that from Friends.
          </p>
        </>
      )}
    </CardDialog>
  )
}
