import { UserCheck, UserPlus } from 'lucide-react'

/** One person in a list: picture, name and username, with a button or label on the right. */
export function PersonRow({ person, onSelect, children }) {
  const name = person.display_name || (person.username ? `@${person.username}` : 'Scooper')

  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <button
        type="button"
        onClick={onSelect}
        className="group flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        {person.avatar_url ? (
          <img
            src={person.avatar_url}
            alt=""
            loading="lazy"
            className="h-11 w-11 shrink-0 rounded-full object-cover"
          />
        ) : (
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-pink-100 text-base font-bold text-pink-800">
            {(person.display_name || person.username || 'S')[0].toUpperCase()}
          </span>
        )}
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-semibold text-ink group-hover:text-berry">
            {name}
          </span>
          {person.username && person.display_name && (
            <span className="block truncate text-[13px] text-muted">@{person.username}</span>
          )}
        </span>
      </button>
      {children}
    </li>
  )
}

export function FollowButton({ isFollowing, followLabel = 'Follow', disabled, onClick }) {
  const Icon = isFollowing ? UserCheck : UserPlus
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition disabled:opacity-50 ${
        isFollowing
          ? 'bg-cream text-ink hover:bg-pink-100'
          : 'bg-pink-600 text-white hover:bg-pink-700'
      }`}
    >
      <Icon className="h-4 w-4" />
      {isFollowing ? 'Following' : followLabel}
    </button>
  )
}
