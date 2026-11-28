import { useState } from 'react'
import { BookImage, ChevronRight, ExternalLink, ImageOff, Search } from 'lucide-react'
import designs from './data/catalog.json'
import { lookup } from './catalog'
import type { Design } from './catalog'
export function ArtImage({ design, onError }: { design: Design; onError?: () => void }) {
  const [failed, setFailed] = useState(false)
  return (
    <span className={'art-image ' + (design.id === 'cmb-classic-platinum' ? 'cmb-crop' : '')}>
      {failed ? (
        <ImageOff size={20} />
      ) : (
        <img
          src={design.image}
          alt={design.name + ' 产品卡面'}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => {
            setFailed(true)
            onError?.()
          }}
        />
      )}
    </span>
  )
}
export function CatalogPicker({
  selected,
  choose,
}: {
  selected?: string
  choose: (design?: Design) => void
}) {
  const [show, setShow] = useState(false),
    [q, setQ] = useState(''),
    [region, setRegion] = useState('all'),
    [limit, setLimit] = useState(12)
  const current = lookup.get(selected || '')
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const results = designs.filter(
    (d) =>
      (region === 'all' || d.region === region) &&
      words.every((word) => (d.bank + ' ' + d.name + ' ' + d.network).toLowerCase().includes(word)),
  )
  return (
    <div className="catalog-field full">
      <div className="catalog-heading">
        <span>
          <BookImage size={16} />
          卡面图库
        </span>
        <button type="button" className="text-link" onClick={() => setShow(!show)}>
          {show ? '收起图库' : '选择卡面'}
          <ChevronRight size={14} />
        </button>
      </div>
      {current && (
        <div className="picked-art">
          <ArtImage key={current.id} design={current} />
          <span>
            {current.bank} · {current.name}
            <a href={current.source} target="_blank" rel="noreferrer">
              图片来源 <ExternalLink size={11} />
            </a>
          </span>
          <button type="button" className="subtle" onClick={() => choose(undefined)}>
            移除
          </button>
        </div>
      )}
      {show && (
        <div className="catalog-results">
          <label className="search">
            <Search size={15} />
            <input
              aria-label="搜索卡面"
              placeholder="输入银行或产品名，如 Chase Sapphire"
              value={q}
              onChange={(e) => {
                setQ(e.target.value)
                setLimit(12)
              }}
            />
          </label>
          <div className="catalog-tools">
            <select
              aria-label="图库地区"
              value={region}
              onChange={(e) => {
                setRegion(e.target.value)
                setLimit(12)
              }}
            >
              <option value="all">全部地区</option>
              <option value="CN">中国</option>
              <option value="US">美国</option>
            </select>
            <small>{results.length} 款卡面</small>
          </div>
          <div className="art-grid">
            {results.slice(0, limit).map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  choose(d)
                  setShow(false)
                }}
              >
                <ArtImage key={d.id} design={d} />
                <small>{d.bank}</small>
                <strong>{d.name}</strong>
              </button>
            ))}
          </div>
          {!results.length && <p className="muted">暂无匹配卡面，可以继续使用自定义颜色。</p>}
          {results.length > limit && (
            <button type="button" className="text-link" onClick={() => setLimit(limit + 12)}>
              显示更多
            </button>
          )}
        </div>
      )}
    </div>
  )
}
