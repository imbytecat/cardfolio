import { useEffect, useRef, useState } from 'react'
import { ArtImage } from './Catalog'
import { designFor } from './catalog'
import { Nfc } from 'lucide-react'
import type { Card, Color } from './model'

function paint(canvas: HTMLCanvasElement, color: Color) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = 600,
    h = 320
  canvas.width = w * 2
  canvas.height = h * 2
  ctx.scale(2, 2)
  const bg = ctx.createLinearGradient(0, 0, w, h)
  const palette = {
    forest: ['#124e3f', '#237b5a', '#70a482'],
    ocean: ['#152f57', '#235081', '#538bb0'],
    clay: ['#75452e', '#aa7050', '#d2a581'],
  }[color]
  palette.forEach((v, i) => bg.addColorStop(i / 2, v))
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)
  if (color === 'forest') {
    // Offset contour lines form a folded sheet on the face of the card.
    for (let i = 0; i < 114; i++) {
      const k = i / 113
      ctx.beginPath()
      for (let x = -4; x <= 604; x += 3) {
        const y =
          252 - 228 * k + 81 * Math.sin(x / 114 + k * 3.7) + 49 * Math.sin(x / 175 - k * 5.2) - x * 0.12
        if (x === -4) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      const opacity = (0.13 + 0.32 * Math.pow(Math.sin(k * Math.PI), 2)).toFixed(2)
      ctx.strokeStyle = 'rgba(192,239,196,' + opacity + ')'
      ctx.lineWidth = 0.72
      ctx.stroke()
    }
  } else if (color === 'ocean') {
    const faces = [
      [
        [180, 320],
        [447, 0],
        [335, 217],
      ],
      [
        [236, 320],
        [471, 0],
        [375, 254],
      ],
      [
        [283, 320],
        [529, -5],
        [420, 247],
      ],
      [
        [318, 320],
        [596, -10],
        [475, 224],
      ],
      [
        [392, 320],
        [630, 26],
        [530, 246],
      ],
      [
        [434, 320],
        [625, 113],
        [566, 265],
      ],
      [
        [447, 0],
        [600, 0],
        [335, 217],
      ],
      [
        [335, 217],
        [433, 134],
        [236, 320],
      ],
      [
        [375, 254],
        [488, 125],
        [284, 320],
      ],
      [
        [420, 247],
        [545, 99],
        [318, 320],
      ],
    ]
    faces.forEach((p, i) => {
      const grad = ctx.createLinearGradient(p[0][0], p[0][1], p[1][0], p[1][1])
      grad.addColorStop(0, i % 2 ? 'rgba(13,35,73,.66)' : 'rgba(178,221,246,.32)')
      grad.addColorStop(1, i % 2 ? 'rgba(136,192,228,.46)' : 'rgba(177,218,243,.04)')
      ctx.beginPath()
      p.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
      ctx.closePath()
      ctx.fillStyle = grad
      ctx.fill()
    })
    for (let i = 0; i < 33; i++) {
      ctx.beginPath()
      ctx.moveTo(155 + i * 8, 330)
      ctx.lineTo(438 + i * 8, -10)
      ctx.strokeStyle = 'rgba(188,220,245,.16)'
      ctx.lineWidth = 0.6
      ctx.stroke()
    }
  } else {
    for (let i = 0; i < 112; i++) {
      const r = 28 + i * 3.2
      ctx.beginPath()
      for (let t = 0; t <= Math.PI * 2 + 0.02; t += 0.022) {
        const scallop =
          r * (1 + 0.056 * Math.sin(t * 6 + i * 0.017) + 0.018 * Math.cos(t * 13 - i * 0.01))
        const x = 533 + scallop * Math.cos(t) * 1.04,
          y = 192 + scallop * Math.sin(t) * 0.86
        if (t === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.closePath()
      ctx.strokeStyle = i % 5 === 0 ? 'rgba(255,225,180,.53)' : 'rgba(255,221,181,.33)'
      ctx.lineWidth = i % 5 === 0 ? 1.1 : 0.72
      ctx.stroke()
    }
  }
  const shade = ctx.createLinearGradient(0, 0, w, 0)
  shade.addColorStop(0, 'rgba(8,21,19,.27)')
  shade.addColorStop(0.63, 'rgba(8,21,19,0)')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, w, h)
  // Fixed grain keeps the printed texture stable across renders.
  let seed = 23
  for (let i = 0; i < 11500; i++) {
    seed = (seed * 16807) % 2147483647
    const x = seed % w
    seed = (seed * 16807) % 2147483647
    const y = seed % h
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.045)' : 'rgba(0,0,0,.035)'
    ctx.fillRect(x, y, 0.85, 0.85)
  }
}
export function CardFace({ card, onClick }: { card: Card; onClick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const design = designFor(card)
  const [failed, setFailed] = useState('')
  useEffect(() => {
    if (ref.current) paint(ref.current, card.color)
  }, [card.color, card.art, card.image, failed])
  if (card.image || (design && failed !== design.id))
    return (
      <button
        className="product-card"
        onClick={onClick}
        aria-label={'查看 ' + card.bank + ' ' + card.name + ' 尾号 ' + card.last4}
      >
        <span className="product-picture">
          {card.image ? (
            <img src={card.image} alt={card.name + ' 个人卡面'} />
          ) : (
            design && <ArtImage key={design.id} design={design} onError={() => setFailed(design.id)} />
          )}
        </span>
        <span className="product-caption">
          <span>
            <strong>{card.name}</strong>
            <small>
              {card.bank} · {card.currency}
            </small>
          </span>
          <b>•••• {card.last4}</b>
        </span>
      </button>
    )
  return (
    <button
      className={'card-face ' + card.color}
      onClick={onClick}
      aria-label={'查看 ' + card.bank + ' ' + card.name + ' 尾号 ' + card.last4}
    >
      <canvas ref={ref} aria-hidden="true" />
      <span className="card-face-inner">
        <span className="face-top">
          <span className="issuer">{card.bank}</span>
          <span className="region">
            {card.region} · {card.currency}
          </span>
        </span>
        <span className="face-name">{card.name}</span>
        <span className="chip-row">
          <span className="chip">
            <i />
            <b />
          </span>
          <Nfc size={19} strokeWidth={1.5} />
        </span>
        <span className="face-bottom">
          <span className="last4">
            <span>••••</span> {card.last4}
          </span>
          <Network card={card} />
        </span>
      </span>
    </button>
  )
}
function Network({ card }: { card: Card }) {
  if (card.network === 'UnionPay')
    return (
      <span className="unionpay" aria-label="银联">
        <i />
        <i />
        <i />
        <b>UnionPay</b>
      </span>
    )
  if (card.network === 'Amex')
    return (
      <span className="amex">
        AMERICAN
        <br />
        EXPRESS
      </span>
    )
  if (card.network === 'Visa') return <span className="visa">VISA</span>
  if (card.network === 'Mastercard') return <span className="mastercard" aria-label="Mastercard" />
  return <span />
}
