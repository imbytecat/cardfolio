/** Downscales an image into a JPEG data URL small enough for the wallet (≤ 64 KB). */
export async function toThumbnail(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 30 * 1024 * 1024)
    throw new Error('请选择 30 MB 以内的 PNG、JPEG 或 WebP 图片')
  const bitmap = await createImageBitmap(file)
  try {
    const ratio = Math.min(1, 960 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio))
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio))
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.86, 0.72, 0.58, 0.44, 0.3]) {
      const url = canvas.toDataURL('image/jpeg', quality)
      if (url.length <= 65536) return url
    }
    throw new Error('图片细节过多，请先裁剪后再导入')
  } finally {
    bitmap.close()
  }
}
