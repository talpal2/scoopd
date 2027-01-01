import { isAppleTouchDevice } from './homeScreen'

// A photo taken from a web page goes only to the page: phones don't add it to
// Photos, and no web app can do that without a tap.

/**
 * Whether "Take photo" needs its own button. iPhones always offer the camera, the
 * library and files in one menu, and a web app can't change that menu, so a second
 * button would only repeat it. Android's photo picker often has no camera in it.
 */
export function needsCameraButton() {
  return /Android/.test(navigator.userAgent)
}

/**
 * iPhones call a photo just taken for a web page "image.jpg", while photos from the
 * library keep a name like IMG_1234.
 */
export function isFromIPhoneCamera(file) {
  return isAppleTouchDevice() && /^image\.jpe?g$/i.test(file?.name || '')
}

/** A copy named after the day, such as scoopd-2027-01-01.jpg. */
function nameForPhone(file) {
  const day = new Date(file.lastModified)
  const date = [
    day.getFullYear(),
    String(day.getMonth() + 1).padStart(2, '0'),
    String(day.getDate()).padStart(2, '0'),
  ].join('-')
  const ending = file.type === 'image/png' ? 'png' : file.type === 'image/heic' ? 'heic' : 'jpg'
  return new File([file], `scoopd-${date}.${ending}`, {
    type: file.type || 'image/jpeg',
    lastModified: file.lastModified,
  })
}

/**
 * How this device can save a photo: 'share' (iPhone's share menu, which has Save
 * Image), 'download' (Android), or null. On an iPhone a download would go to Files,
 * or replace the whole app when it was opened from the Home Screen.
 */
export function getSavePhotoWay(file) {
  if (isAppleTouchDevice()) {
    return navigator.canShare?.({ files: [nameForPhone(file)] }) ? 'share' : null
  }
  return /Android/.test(navigator.userAgent) ? 'download' : null
}

/**
 * Saves the photo in full size. Call it straight from a tap, because browsers refuse
 * to share otherwise. Answers 'done', 'canceled' or 'failed'.
 */
export async function savePhotoToPhone(file) {
  const photo = nameForPhone(file)
  try {
    if (getSavePhotoWay(file) === 'share') {
      // Only the file: with a title or text, iPhones can leave out Save Image
      await navigator.share({ files: [photo] })
    } else {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(photo)
      link.download = photo.name
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60000)
    }
    return 'done'
  } catch (error) {
    return error?.name === 'AbortError' ? 'canceled' : 'failed'
  }
}
