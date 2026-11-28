import { useState } from 'react'
import { ArrowRightLeft, Trash2 } from 'lucide-react'
import { useRates } from './useRates'
import { UnitSelect } from './MoneyInput'
import { convert, decimalRate, money, scale, unitName } from './money'
import { offset, uid } from './model'
import type { Expense, Wallet } from './model'

export function HomeCurrency({
  wallet,
  save,
}: {
  wallet: Wallet
  save: (data: Wallet) => Promise<void>
}) {
  const [unit, setUnit] = useState(wallet.homeCurrency),
    [error, setError] = useState('')
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        try {
          await save({ ...wallet, homeCurrency: unit })
        } catch (e) {
          setError((e as Error).message)
        }
      }}
    >
      <div className="form-grid">
        <label className="field full">
          <span>常用币种</span>
          <UnitSelect value={unit} onChange={setUnit} />
        </label>
        <p className="hint full">用于汇总待还金额，也是新消费的默认原币。</p>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-footer">
        <button className="primary">保存</button>
      </div>
    </form>
  )
}
export function ExpenseForm({
  expense,
  wallet,
  save,
}: {
  expense?: Expense
  wallet: Wallet
  save: (data: Wallet) => Promise<void>
}) {
  const [cardId, setCard] = useState(expense?.cardId || wallet.cards[0].id)
  const [from, setFrom] = useState(expense?.from || wallet.homeCurrency)
  const [date, setDate] = useState(expense?.date || offset(0))
  const [amount, setAmount] = useState(expense ? String(expense.original / scale(from)) : '')
  const [manual, setManual] = useState(expense?.source === 'manual'),
    [custom, setCustom] = useState(expense?.rate || '')
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [confirm, setConfirm] = useState(false)
  function resetManualRate() {
    setManual(false)
    setCustom('')
  }
  const card = wallet.cards.find((c) => c.id === cardId)!
  const [chosen, setChosen] = useState(expense?.to || '')
  const options = [
    ...new Set(
      [
        card.currency,
        ...(card.otherCurrencies || []),
        ...(expense?.cardId === cardId ? [expense.to] : []),
      ].filter((v): v is string => !!v),
    ),
  ]
  const to = options.includes(chosen) ? chosen : options.includes(from) ? from : card.currency
  const saved =
    expense?.from === from &&
    expense?.to === to &&
    expense?.date === date &&
    expense?.source === 'Frankfurter'
      ? expense
      : undefined
  const data = useRates(from, date, from !== to && !manual && !saved)
  const q = data?.rates[to]
  const same = from === to
  const rate = same ? '1' : manual ? custom : saved?.rate || (q ? decimalRate(q.rate) : '')
  const rateDate = same || manual ? date : saved?.rateDate || q?.date || ''
  const original = Math.round(Number(amount) * scale(from))
  const settled = convert(original, from, to, rate)
  async function persist(data: Wallet) {
    setBusy(true)
    try {
      await save(data)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        setError('')
        const name = String(new FormData(e.currentTarget).get('name') || '').trim()
        if (!name || !Number.isFinite(settled) || settled > 99999999999 || original <= 0 || !rateDate) {
          setError('请检查金额并提供有效汇率')
          return
        }
        const entry: Expense = {
          id: expense?.id || uid(),
          name,
          cardId,
          date,
          from,
          to,
          original,
          settled,
          rate,
          rateDate,
          source: same ? 'same' : manual ? 'manual' : 'Frankfurter',
        }
        void persist({
          ...wallet,
          expenses: expense
            ? wallet.expenses.map((v) => (v.id === expense.id ? entry : v))
            : [...wallet.expenses, entry],
        })
      }}
    >
      <div className="form-grid">
        <label className="field full">
          <span>消费说明</span>
          <input
            name="name"
            required
            maxLength={60}
            defaultValue={expense?.name}
            placeholder="例如，东京晚餐"
          />
        </label>
        <label className="field full">
          <span>付款卡片</span>
          <select
            value={cardId}
            onChange={(e) => {
              setCard(e.target.value)
              setChosen('')
              resetManualRate()
            }}
          >
            {wallet.cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.bank} · {c.name} · {c.currency}
              </option>
            ))}
          </select>
        </label>
        {options.length > 1 && (
          <label className="field full">
            <span>入账子账户</span>
            <select
              value={to}
              onChange={(e) => {
                setChosen(e.target.value)
                resetManualRate()
              }}
            >
              {options.map((unit) => (
                <option key={unit}>{unit}</option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          <span>消费币种</span>
          <UnitSelect
            value={from}
            onChange={(unit) => {
              setFrom(unit)
              resetManualRate()
            }}
          />
        </label>
        <label className="field">
          <span>消费金额</span>
          <input
            type="number"
            step={1 / scale(from)}
            min={1 / scale(from)}
            max={99999999999 / scale(from)}
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0"
          />
        </label>
        <label className="field full">
          <span>消费日期</span>
          <input
            type="date"
            max={offset(0)}
            required
            value={date}
            onChange={(e) => {
              setDate(e.target.value)
              resetManualRate()
            }}
          />
        </label>
        {!same && (
          <label className="check-label full">
            <input
              type="checkbox"
              checked={manual}
              onChange={(e) => {
                setManual(e.target.checked)
                if (!custom && rate) setCustom(rate)
              }}
            />
            手动指定银行汇率
          </label>
        )}
        {!same && manual && (
          <label className="field full">
            <span>
              1 {from} 可兑换的 {to}
            </span>
            <input
              required
              type="text"
              inputMode="decimal"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              placeholder="例如，0.9356"
            />
          </label>
        )}
        <div className="fx-preview full">
          <span>
            <ArrowRightLeft size={16} />
            {unitName(to)}入账估算
          </span>
          <strong>{rate && Number.isFinite(settled) ? money(settled, to) : '—'}</strong>
          <small>
            {same
              ? '同币种，按原金额入账。'
              : rate
                ? '1 ' +
                  from +
                  ' = ' +
                  rate +
                  ' ' +
                  to +
                  ' · ' +
                  (manual ? '手动汇率' : rateDate + ' Frankfurter')
                : data
                  ? '暂无参考汇率，请手动填写。'
                  : '正在查询消费日参考汇率…'}
          </small>
        </div>
      </div>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <div className="form-footer">
        {expense && (
          <button
            type="button"
            className="subtle danger"
            disabled={busy}
            onClick={() =>
              confirm
                ? void persist({
                    ...wallet,
                    expenses: wallet.expenses.filter((x) => x.id !== expense.id),
                  })
                : setConfirm(true)
            }
          >
            <Trash2 size={14} />
            {confirm ? '确认删除' : '删除'}
          </button>
        )}
        <button disabled={busy || !rate} className="primary">
          保存消费
        </button>
      </div>
    </form>
  )
}
