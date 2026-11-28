import { useState } from 'react'
import { CardForm } from './Forms'
import { guide } from './guide'
import type { Wallet } from './model'
export function CardEntry({ wallet, save }: { wallet: Wallet; save: (w: Wallet) => Promise<void> }) {
  const [key, setKey] = useState('')
  const templates = [...guide, ...wallet.templates],
    preset = templates.find((t) => t.key === key)
  return (
    <>
      <label className="field entry-source">
        <span>建卡方式</span>
        <select value={key} onChange={(e) => setKey(e.target.value)}>
          <option value="">手动填写</option>
          {[
            ['系统预设', guide],
            ['我的模板', wallet.templates],
          ].map(([group, items]) =>
            Array.isArray(items) && items.length > 0 ? (
              <optgroup key={String(group)} label={String(group)}>
                {items.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.bank} · {t.name}
                  </option>
                ))}
              </optgroup>
            ) : null,
          )}
        </select>
      </label>
      <CardForm key={key} preset={preset} wallet={wallet} save={save} />
    </>
  )
}
