// How long a phone may keep a photo: a year. Every upload gets a new name, so a
// saved photo is never out of date.
export const PHOTO_CACHE_SECONDS = '31536000'

export async function compressScoopImage(file, maxWidth = 1080, quality = 0.78) {
  if (!file || !file.type.startsWith('image/')) return null

  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })

  const img = await new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = reject
    image.src = dataUrl
  })

  const scale = img.width > maxWidth ? maxWidth / img.width : 1
  const width = Math.round(img.width * scale)
  const height = Math.round(img.height * scale)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0, width, height)

  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return resolve(file)
        resolve(new File([blob], `scoop-${Date.now()}.jpg`, { type: 'image/jpeg' }))
      },
      'image/jpeg',
      quality
    )
  })
}
