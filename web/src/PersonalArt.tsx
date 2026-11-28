import { useState } from 'react'
import { ExternalLink, Upload } from 'lucide-react'

async function thumbnail(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 30 * 1024 * 1024)
    throw new Error('请选择 30 MB 以内的 PNG、JPEG 或 WebP 图片')
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas'),
      ratio = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height))
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio))
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio))
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.85, 0.65, 0.45, 0.25]) {
      const url = canvas.toDataURL('image/jpeg', quality)
      if (url.length <= 65536) return url
    }
    throw new Error('图片细节过多，请缩小图片后重试')
  } finally {
    bitmap.close()
  }
}
export function PersonalArt({
  query,
  image,
  source,
  onChange,
}: {
  query: string
  image: string
  source: string
  onChange: (image: string, source: string) => void
}) {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  return (
    <div className="personal-art full">
      <div className="catalog-heading">
        <b>个人卡面</b>
        <a
          className="text-link"
          href={'https://cardart.cc/explore?' + new URLSearchParams({ q: query.trim() })}
          target="_blank"
          rel="noreferrer"
        >
          在 CardArt 搜索 <ExternalLink size={13} />
        </a>
      </div>
      <p className="hint">导入下载的卡面作品。请勿上传带有完整卡号的实体卡照片。</p>
      <label className="upload-art">
        <Upload size={14} />
        {busy ? '正在处理…' : image ? '更换图片' : '导入卡面图片'}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-label="导入卡面图片"
          disabled={busy}
          onChange={async (e) => {
            const f = e.target.files?.[0]
            if (!f) return
            e.target.value = ''
            setError('')
            setBusy(true)
            try {
              onChange(await thumbnail(f), source)
            } catch (err) {
              setError((err as Error).message)
            } finally {
              setBusy(false)
            }
          }}
        />
      </label>
      {image && (
        <>
          <div className="imported-art">
            <img src={image} alt="已导入的个人卡面" />
            <button type="button" className="text-link" onClick={() => onChange('', '')}>
              移除图片
            </button>
          </div>
          <label className="field">
            <span>CardArt 作品链接（选填）</span>
            <input
              type="url"
              pattern="https://cardart[.]cc/c/.+"
              maxLength={350}
              value={source}
              onChange={(e) => onChange(image, e.target.value)}
              placeholder="https://cardart.cc/c/…"
            />
          </label>
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
