import { useRef, useState } from 'react'
import { MILKSHAKE, VESSELS } from '../constants/iceCreamOptions'
import { blendFlavors, unblendFlavors } from './milkshake'

/**
 * The milkshake rules for Log and Edit. Use `pickVessel`, `pickStyle` and `pickRatingMode`
 * for what the member taps, and show `MilkshakeSwitch` while `asking`.
 * `onCombine` gets the flavors when separate ratings become one.
 */
export function useMilkshake({
  setFlavors,
  flavors,
  vessel,
  setVessel,
  ratingMode,
  setRatingMode,
  onCombine,
}) {
  const [asking, setAsking] = useState(false)
  const [showComboOnly, setShowComboOnly] = useState(false)
  const vesselBefore = useRef(null)
  const isMilkshake = vessel === MILKSHAKE

  function blend() {
    vesselBefore.current = vessel
    setVessel(MILKSHAKE)
    setFlavors(blendFlavors)
    setShowComboOnly(false)
  }

  function start() {
    if (isMilkshake) return
    // Their separate ratings would go, so ask first
    if (flavors.length > 1 && ratingMode === 'individual') setAsking(true)
    else blend()
  }

  function pickVessel(next) {
    if (next === MILKSHAKE) {
      start()
      return
    }
    setVessel(next)
    if (isMilkshake) setFlavors(unblendFlavors)
  }

  function pickStyle(flavorId, style) {
    if (style === MILKSHAKE) {
      start()
      return
    }
    if (isMilkshake) setVessel(vesselBefore.current || VESSELS[0])
    setFlavors((prev) =>
      (isMilkshake ? unblendFlavors(prev) : prev).map((flavor) =>
        flavor.id === flavorId ? { ...flavor, baseStyle: style } : flavor
      )
    )
  }

  function pickRatingMode(next) {
    const refused = isMilkshake && next === 'individual'
    setShowComboOnly(refused)
    if (!refused) setRatingMode(next)
  }

  function confirmSwitch() {
    onCombine(flavors)
    setRatingMode('combo')
    blend()
    setAsking(false)
  }

  return {
    pickVessel,
    pickStyle,
    pickRatingMode,
    showComboOnly: isMilkshake && showComboOnly,
    asking,
    confirmSwitch,
    cancelSwitch: () => setAsking(false),
  }
}
