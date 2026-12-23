import { useEffect, useRef, useState } from 'react'
import { LogOut, Pencil, Settings } from 'lucide-react'

/** The gear on your own profile: edit your profile or log out. */
export default function ProfileSettingsMenu({ onEditProfile, onLogOut }) {
  const [open, setOpen] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => {
    if (!open) return
    function handleOutsideClick(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [open])

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        aria-label="Settings"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="rounded-full p-2 text-ink transition hover:bg-white"
      >
        <Settings className="h-6 w-6" strokeWidth={1.8} />
      </button>

      {open && (
        <div className="absolute right-0 z-30 mt-1 w-44 rounded-2xl bg-white py-1 text-[15px] font-medium text-ink shadow-lg ring-1 ring-black/5">
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              onEditProfile()
            }}
            className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left hover:bg-cream"
          >
            <Pencil className="h-4 w-4 text-muted" />
            Edit profile
          </button>
          <button
            type="button"
            onClick={onLogOut}
            className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left hover:bg-cream"
          >
            <LogOut className="h-4 w-4 text-muted" />
            Log out
          </button>
        </div>
      )}
    </div>
  )
}
