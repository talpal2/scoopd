import { supabase } from './supabase'

// How long a phone may keep a photo: a year. Every upload gets a new name, so a
// saved photo is never out of date.
export const PHOTO_CACHE_SECONDS = '31536000'

// Scoop photos keep their full width, saved lightly enough to be about half the
// size with no difference you can see.
const PHOTO_QUALITY = 0.7

// The little pictures in Past Scoops are 56px, which is 168 dots on the sharpest phones
const SMALL_PHOTO_SIDE = 168

// Only photos saved with a small copy have this ending, so older ones still show
const FULL_ENDING = '-full.jpg'
const SMALL_ENDING = '-small.jpg'

/** The small copy of a scoop photo, or the photo itself if it was saved before there were copies. */
export function getSmallPhotoUrl(photoUrl) {
  if (!photoUrl?.endsWith(FULL_ENDING)) return photoUrl
  return photoUrl.slice(0, -FULL_ENDING.length) + SMALL_ENDING
}

async function openImage(file) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })

  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = reject
    image.src = dataUrl
  })
}

/** Redraws an image as a JPEG. Null if the browser can't. */
function saveAsJpeg(img, scale, quality) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.width * scale)
  canvas.height = Math.round(img.height * scale)
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
}

export async function compressScoopImage(file, maxWidth = 1080, quality = PHOTO_QUALITY) {
  if (!file || !file.type.startsWith('image/')) return null

  const img = await openImage(file)
  return (await saveAsJpeg(img, Math.min(1, maxWidth / img.width), quality)) || file
}

async function upload(path, image) {
  const { error } = await supabase.storage
    .from('scoop-photos')
    .upload(path, image, { cacheControl: PHOTO_CACHE_SECONDS })
  if (error) throw error
}

/**
 * Saves a scoop's photo and a small copy of it, and returns the photo's address.
 * Used by both the Log and Edit forms.
 */
export async function uploadScoopPhoto(userId, file) {
  const photo = await compressScoopImage(file)
  const path = `${userId}/${Date.now()}-scoop`

  let hasSmallCopy = false
  try {
    const img = await openImage(photo)
    const scale = Math.min(1, SMALL_PHOTO_SIDE / Math.min(img.width, img.height))
    const small = await saveAsJpeg(img, scale, PHOTO_QUALITY)
    if (small) {
      await upload(path + SMALL_ENDING, small)
      hasSmallCopy = true
    }
  } catch {
    // The scoop matters more than its small copy, so carry on without one
  }

  const photoPath = path + (hasSmallCopy ? FULL_ENDING : '.jpg')
  await upload(photoPath, photo)
  return supabase.storage.from('scoop-photos').getPublicUrl(photoPath).data.publicUrl
}

/**
 * Deletes a photo's file, and its small copy, once nothing uses it. Call it after
 * the scoop or profile has been deleted or saved without the photo. Members can
 * only delete their own files. If it fails, a file is left over and nothing breaks.
 */
export async function removeUnusedPhoto(photoUrl) {
  const path = photoUrl?.split('/scoop-photos/')[1]
  if (!path) return

  try {
    const [scoops, profiles] = await Promise.all([
      supabase.from('check_ins').select('id').eq('photo_url', photoUrl).limit(1),
      supabase.from('profiles').select('id').eq('avatar_url', photoUrl).limit(1),
    ])
    // Only when both answers are a clear "nobody uses this"
    if (scoops.data?.length !== 0 || profiles.data?.length !== 0) return

    const decodedPath = decodeURIComponent(path)
    await supabase.storage
      .from('scoop-photos')
      .remove(Array.from(new Set([decodedPath, getSmallPhotoUrl(decodedPath)])))
  } catch {
    // Not worth interrupting anyone for
  }
}
