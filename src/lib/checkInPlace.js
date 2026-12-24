// Where a scoop was had: at home or at a shop, and the shop's address. Kept apart
// from the Log and Edit forms, so the Feed can use these without loading the forms.
export const SCOOPD_AT_HOME_LABEL = "Scoop'd at Home!"
export const HOMEMADE_MAKER_NAME = 'Homemade'

export function isCheckInAtHome(checkInOrMaker) {
  if (!checkInOrMaker) return false
  if (typeof checkInOrMaker.acquisition_channel === 'string') {
    if (checkInOrMaker.acquisition_channel === 'in_shop') return false
    if (
      checkInOrMaker.acquisition_channel === 'retail' ||
      checkInOrMaker.acquisition_channel === 'parlor_takehome' ||
      checkInOrMaker.acquisition_channel === 'homemade'
    ) {
      return true
    }
  }
  if (typeof checkInOrMaker.is_at_home === 'boolean') {
    return checkInOrMaker.is_at_home
  }
  const label = String(checkInOrMaker.location_label || '')
    .trim()
    .toLowerCase()
  return label === SCOOPD_AT_HOME_LABEL.toLowerCase()
}

export function formatStoreAddress(storeOrCheckIn) {
  if (isCheckInAtHome(storeOrCheckIn)) {
    return ''
  }

  const maker =
    storeOrCheckIn?.makers ??
    storeOrCheckIn?.flavors?.makers ??
    storeOrCheckIn ??
    {}
  if (maker?.type === 'packaged_brand' && !maker?.address && !maker?.city) {
    return ''
  }

  const item = storeOrCheckIn?.makers ? storeOrCheckIn : {}

  const street =
    maker.address ||
    maker.street_address ||
    maker.formatted_address ||
    item.checkin_address ||
    item.address ||
    ''

  const city = maker.city || item.city || ''
  const region = maker.state || maker.region || ''
  const postalCode = maker.postal_code || maker.zip || ''
  const country = maker.country || item.country || ''

  const cityRegionZip = [city, [region, postalCode].filter(Boolean).join(' ')]
    .filter(Boolean)
    .join(', ')

  const parts = [street, cityRegionZip, country].filter(Boolean)

  const deduped = []
  for (const part of parts) {
    const normalized = String(part).trim()
    if (!normalized) continue
    const alreadyIncluded = deduped.some((existing) =>
      existing.toLowerCase().includes(normalized.toLowerCase())
    )
    if (!alreadyIncluded) {
      deduped.push(normalized)
    }
  }

  return deduped.join(', ')
}
