import { useState } from 'react'
import type { FormEvent } from 'react'
import { blankTemplate, templateFromCard } from './templates'
import type { ProductTemplate } from './templates'
import type { Card, Wallet } from './model'
import { currencies, scale } from './money'
import { regions, regionName } from './regions'
import { UnitSelect } from './MoneyInput'
export function ProductForm({
  initial,
  copy,
  wallet,
  save,
}: {
  initial?: ProductTemplate
  copy?: boolean
  wallet: Wallet
  save: (p: ProductTemplate) => Promise<void>
}) {
  const [draft, setDraft] = useState<ProductTemplate>(() =>
    initial ? { ...initial, key: copy ? blankTemplate().key : initial.key } : blankTemplate(),
  )
  const [fee, setFee] = useState(
      initial?.fee == null ? '' : String(initial.fee / scale(initial.units[0])),
    ),
    [other, setOther] = useState(initial?.units.slice(1).join(', ') || '')
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  function baseOn(id: string) {
    const c = wallet.cards.find((c) => c.id === id),
      product = c ? templateFromCard(c, wallet.rules) : blankTemplate()
    setDraft(product)
    setOther(product.units.slice(1).join(', '))
    setFee(product.fee === null ? '' : String(product.fee / scale(product.units[0])))
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const units = [
      ...new Set([
        draft.units[0],
        ...other
          .toUpperCase()
          .split(/[,，、\s]+/)
          .filter(Boolean),
      ]),
    ]
    if (
      units.length > 31 ||
      units.some((u) => !currencies.includes(u)) ||
      !draft.name.trim() ||
      !draft.bank.trim()
    ) {
      setError('请填写产品、银行和有效币种')
      return
    }
    setBusy(true)
    try {
      await save({
        ...draft,
        units,
        fee: fee === '' ? null : Math.round(Number(fee) * scale(units[0])),
        bank: draft.bank.trim(),
        name: draft.name.trim(),
      })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit}>
      <div className="form-grid">
        {!initial && (
          <label className="field full">
            <span>起点</span>
            <select defaultValue="" onChange={(e) => baseOn(e.target.value)}>
              <option value="">空白产品</option>
              {wallet.cards.map((c) => (
                <option key={c.id} value={c.id}>
                  从持卡复制 · {c.bank} {c.name} {c.last4}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          <span>产品名称</span>
          <input
            required
            maxLength={60}
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </label>
        <label className="field">
          <span>发卡银行</span>
          <input
            required
            maxLength={45}
            value={draft.bank}
            onChange={(e) => setDraft({ ...draft, bank: e.target.value })}
          />
        </label>
        <label className="field">
          <span>发卡地区</span>
          <select value={draft.region} onChange={(e) => setDraft({ ...draft, region: e.target.value })}>
            {regions.map((c) => (
              <option key={c} value={c}>
                {regionName(c)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>卡组织</span>
          <select
            value={draft.network}
            onChange={(e) => setDraft({ ...draft, network: e.target.value as Card['network'] })}
          >
            {['Visa', 'Mastercard', 'UnionPay', 'Amex', 'Other'].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>默认入账币种</span>
          <UnitSelect value={draft.units[0]} onChange={(u) => setDraft({ ...draft, units: [u] })} />
        </label>
        <label className="field">
          <span>其他入账币种</span>
          <input value={other} onChange={(e) => setOther(e.target.value)} placeholder="例如 HKD, USD" />
        </label>
        <label className="field">
          <span>标准年费（{draft.units[0]}）</span>
          <input
            type="number"
            min="0"
            step={1 / scale(draft.units[0])}
            max={99999999999 / scale(draft.units[0])}
            value={fee}
            onChange={(e) => setFee(e.target.value)}
            placeholder="未知可留空"
          />
        </label>
        <label className="field">
          <span>别名（可选）</span>
          <input
            maxLength={90}
            value={draft.alias}
            onChange={(e) => setDraft({ ...draft, alias: e.target.value })}
          />
        </label>
        <label className="field full">
          <span>年费说明</span>
          <textarea
            maxLength={150}
            rows={2}
            value={draft.feeNote}
            onChange={(e) => setDraft({ ...draft, feeNote: e.target.value })}
          />
        </label>
        <p className="hint full">
          模板保存产品资料和 {draft.items.length} 条规则定义。保存后可增减规则，或用于建立一张新卡。
        </p>
      </div>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <div className="form-footer">
        <button className="primary" disabled={busy}>
          保存模板
        </button>
      </div>
    </form>
  )
}
