import { EXTRA_GROUPS } from '../constants/iceCreamOptions'

// Extras are the toppings, mix-ins and dips of a whole scoop, as [{ kind, name }]. They are saved
// inside `flavor_breakdown`, next to `items`, so they need no column of their own.

// The order they read in on a card: "with chocolate shell, Oreo and rainbow sprinkles"
const READING_ORDER = ['dipped', 'mix-in', 'topping']

const getKey = (name) => String(name).trim().toLowerCase().replace(/\s+/g, ' ')

const isSame = (a, b) => a.kind === b.kind && getKey(a.name) === getKey(b.name)

const findOption = ({ kind, name }) =>
  EXTRA_GROUPS.find((group) => group.kind === kind)?.options.find(
    (option) => getKey(option.name) === getKey(name)
  )

/** A check-in's extras. Empty for scoops without any, including all from before extras existed. */
export function getExtras(checkIn) {
  const saved = checkIn?.flavor_breakdown?.extras
  if (!Array.isArray(saved)) return []
  return saved.filter(
    (extra) => READING_ORDER.includes(extra?.kind) && typeof extra.name === 'string' && extra.name.trim()
  )
}

export const hasExtra = (extras, extra) => extras.some((picked) => isSame(picked, extra))

export function toggleExtra(extras, extra) {
  return hasExtra(extras, extra)
    ? extras.filter((picked) => !isSame(picked, extra))
    : [...extras, extra]
}

/**
 * The extras plus one typed into a group. A blank or already picked one changes nothing, and
 * one that group already has a button for picks that button.
 */
export function addTypedExtra(extras, kind, typed) {
  const name = typed.trim().replace(/\s+/g, ' ')
  if (!name || hasExtra(extras, { kind, name })) return extras
  return [...extras, { kind, name: findOption({ kind, name })?.name || name }]
}

/** A group's buttons: the ones everybody has, then the picked ones this member typed. */
export function getGroupExtras(group, extras) {
  const options = group.options.map(({ name }) => ({ kind: group.kind, name }))
  return [
    ...options,
    ...extras.filter((extra) => extra.kind === group.kind && !hasExtra(options, extra)),
  ]
}

/** A typed extra keeps its spelling, but a button always starts with a capital. */
export const getExtraLabel = ({ name }) => name.charAt(0).toUpperCase() + name.slice(1)

/** "with hot fudge and nuts", or '' without extras. */
export function describeExtras(extras) {
  const names = [...extras]
    .sort((a, b) => READING_ORDER.indexOf(a.kind) - READING_ORDER.indexOf(b.kind))
    .map((extra) => findOption(extra)?.phrase || extra.name)
  const unique = [...new Map(names.map((name) => [getKey(name), name])).values()]
  if (unique.length === 0) return ''
  const last = unique.pop()
  return `with ${unique.length > 0 ? `${unique.join(', ')} and ` : ''}${last}`
}

/** Adds the extras to a breakdown about to be saved, leaving it as it was without any. */
export function withExtras(breakdown, extras) {
  return extras.length > 0 ? { ...breakdown, extras } : breakdown
}
