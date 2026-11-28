import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Check, Cloud, LockKeyhole, Trash2, X } from 'lucide-react'
import { billDates, money, offset, uid } from './model'
import { UnitSelect } from './MoneyInput'
import { regionName, regions } from './regions'
import type { GuideCard } from './guide'
import { CatalogPicker } from './Catalog'
import { PersonalArt } from './PersonalArt'
import { scale, currencies } from './money'
import type { Benefit, Bill, Card, Color, Wallet } from './model'

type Submit = (data: Wallet) => Promise<void>
export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    const prior = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      d.close()
      document.body.style.overflow = prior
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className="dialog"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) {
          const r = ref.current!.getBoundingClientRect()
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
            close()
        }
      }}
      aria-labelledby="dialog-title"
    >
      <div className="dialog-head">
        <h2 id="dialog-title">{title}</h2>
        <button type="button" className="icon-btn" aria-label="关闭" onClick={close}>
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  )
}
function Field({
  label,
  children,
  wide = false,
}: {
  label: string
  children: ReactNode
  wide?: boolean
}) {
  return (
    <label className={'field' + (wide ? ' full' : '')}>
      <span>{label}</span>
      {children}
    </label>
  )
}
function ErrorLine({ error }: { error: string }) {
  return error ? (
    <p className="form-error" role="alert">
      {error}
    </p>
  ) : null
}
const get = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim()
const minor = (fd: FormData, k: string, unit: string) => Math.round(Number(get(fd, k)) * scale(unit))
function upsert<T extends { id: string }>(rows: T[], item: T) {
  return rows.some((r) => r.id === item.id)
    ? rows.map((r) => (r.id === item.id ? item : r))
    : [...rows, item]
}
function useAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  async function act(fn: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败，请重试')
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, act }
}
function Footer({
  busy,
  remove,
  warning,
}: {
  busy: boolean
  remove?: () => Promise<void>
  warning?: string
}) {
  const [confirm, setConfirm] = useState(false)
  return (
    <div className="form-footer">
      {remove &&
        (confirm ? (
          <span className="delete-confirm">
            {warning || '确认删除这条记录？'}{' '}
            <button type="button" disabled={busy} onClick={remove}>
              确认删除
            </button>
          </span>
        ) : (
          <button type="button" className="subtle danger" onClick={() => setConfirm(true)}>
            <Trash2 size={15} />
            删除
          </button>
        ))}
      <button className="primary" disabled={busy}>
        {busy ? '正在保存…' : '保存'}
      </button>
    </div>
  )
}
const colors: [Color, string][] = [
  ['forest', '松绿'],
  ['ocean', '深蓝'],
  ['clay', '赤铜'],
]
export function CardForm({
  card: c,
  wallet,
  save,
  preset,
}: {
  card?: Card
  wallet: Wallet
  save: Submit
  preset?: GuideCard
}) {
  const { act, busy, error } = useAction()
  const [region, setRegion] = useState(c?.region || (preset?.region as Card['region']) || 'CN'),
    [unit, setUnit] = useState(c?.currency || preset?.units[0] || 'CNY'),
    [color, setColor] = useState<Color>(c?.color || 'forest')
  const [alternate, setAlternate] = useState(
    (c?.otherCurrencies || preset?.units.slice(1) || []).join(', '),
  )
  const [fee, setFee] = useState(
    String(
      c
        ? c.feeUnknown
          ? ''
          : c.fee / scale(c.currency)
        : preset?.fee == null
          ? ''
          : preset.fee / scale(preset.units[0]),
    ),
  )
  const [art, setArt] = useState(c?.art || ''),
    [image, setImage] = useState(c?.image || ''),
    [artSource, setSource] = useState(c?.artSource || '')
  const [bank, setBank] = useState(c?.bank || preset?.bank || ''),
    [name, setName] = useState(c?.name || preset?.name || ''),
    [network, setNetwork] = useState(c?.network || (preset?.network as Card['network']) || 'Visa')
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const item: Card = {
      id: c?.id || uid(),
      product: c?.product || preset?.key,
      feeUnknown: fee.trim() === '',
      art,
      image,
      artSource,
      name: get(fd, 'name'),
      bank: get(fd, 'bank'),
      last4: get(fd, 'last4'),
      region,
      currency: unit,
      otherCurrencies: [
        ...new Set(
          alternate
            .toUpperCase()
            .split(/[,，、\s]+/)
            .filter((v) => v && v !== unit),
        ),
      ],
      network: get(fd, 'network') as Card['network'],
      color,
      closeDay: Number(get(fd, 'closeDay')),
      dueDay: Number(get(fd, 'dueDay')),
      fee: minor(fd, 'fee', unit),
      feeDate: get(fd, 'feeDate'),
      feeNote: get(fd, 'feeNote'),
    }
    void act(async () => {
      if (item.otherCurrencies?.some((v) => !currencies.includes(v)))
        throw new Error('请输入支持的三位币种代码，例如 HKD, USD')
      if (!item.name || !item.bank) throw new Error('请填写银行和卡片名称')
      await save({ ...wallet, cards: upsert(wallet.cards, item) })
    })
  }
  return (
    <form onSubmit={submit}>
      <div className="form-grid">
        <CatalogPicker
          selected={art}
          choose={(d) => {
            setArt(d?.id || '')
            if (d) {
              setImage('')
              setSource('')
              if (!c) {
                setBank(d.bank)
                setName(d.name)
                setNetwork(d.network as Card['network'])
                setRegion(d.region as Card['region'])
                setUnit(d.region === 'CN' ? 'CNY' : 'USD')
              }
            }
          }}
        />
        <PersonalArt
          query={[bank, name].join(' ')}
          image={image}
          source={artSource}
          onChange={(img, src) => {
            setImage(img)
            setSource(src)
            if (img) setArt('')
          }}
        />
        <Field label="发卡银行">
          <input
            name="bank"
            value={bank}
            onChange={(e) => setBank(e.target.value)}
            required
            maxLength={45}
            placeholder="例如，招商银行"
          />
        </Field>
        <Field label="卡片名称">
          <input
            name="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={60}
            placeholder="例如，经典白金卡"
          />
        </Field>
        <Field label="发卡地区">
          <select
            value={region}
            onChange={(e) => {
              const v = e.target.value as Card['region']
              setRegion(v)
              if (v === 'CN' || v === 'HK' || v === 'US')
                setUnit(v === 'CN' ? 'CNY' : v === 'HK' ? 'HKD' : 'USD')
            }}
          >
            {regions.map((code) => (
              <option key={code} value={code}>
                {regionName(code)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="默认币种">
          <UnitSelect value={unit} onChange={setUnit} />
        </Field>
        <Field label="其他入账币种（选填）">
          <input
            value={alternate}
            onChange={(e) => setAlternate(e.target.value)}
            placeholder="例如，HKD, USD"
          />
        </Field>
        <Field label="卡号后四位">
          <input
            name="last4"
            pattern="[0-9]{4}"
            maxLength={4}
            inputMode="numeric"
            defaultValue={c?.last4}
            placeholder="0000"
          />
        </Field>
        <Field label="卡组织">
          <select
            name="network"
            value={network}
            onChange={(e) => setNetwork(e.target.value as Card['network'])}
          >
            {['Visa', 'Mastercard', 'Amex', 'UnionPay', 'Other'].map((v, i) => (
              <option value={v} key={v}>
                {['Visa', 'Mastercard', 'American Express', '银联', '其他'][i]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="每月账单日">
          <input
            type="number"
            name="closeDay"
            min="1"
            max="31"
            defaultValue={c?.closeDay || undefined}
          />
        </Field>
        <Field label="每月还款日">
          <input type="number" name="dueDay" min="1" max="31" defaultValue={c?.dueDay || undefined} />
        </Field>
        <Field label={'年费（' + unit + '）'}>
          <input
            name="fee"
            type="number"
            placeholder="待核实"
            min="0"
            max={99999999999 / scale(unit)}
            step={1 / scale(unit)}
            value={fee}
            onChange={(e) => setFee(e.target.value)}
          />
        </Field>
        <Field label="下次年费日期">
          <input name="feeDate" type="date" defaultValue={c?.feeDate} />
        </Field>
        <Field label="年费减免条件" wide>
          <input
            name="feeNote"
            maxLength={150}
            defaultValue={c?.feeNote || preset?.feeNote}
            placeholder="选填，例如，每年消费满 6 笔免年费"
          />
        </Field>
        <fieldset className="color-field full">
          <legend>卡面颜色</legend>
          <div>
            {colors.map(([v, n]) => (
              <label key={v} className={'color-choice ' + (color === v ? 'chosen' : '')}>
                <input
                  type="radio"
                  name="color"
                  value={v}
                  checked={color === v}
                  onChange={() => setColor(v)}
                />
                <i className={v}>{color === v && <Check size={12} />}</i>
                {n}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <ErrorLine error={error} />
      <Footer
        busy={busy}
        warning="将一并删除关联消费、账单和权益。"
        remove={
          c
            ? () =>
                act(() =>
                  save({
                    ...wallet,
                    expenses: wallet.expenses.filter((x) => x.cardId !== c.id),
                    cards: wallet.cards.filter((x) => x.id !== c.id),
                    bills: wallet.bills.filter((x) => x.cardId !== c.id),
                    rules: wallet.rules.map((r) => ({
                      ...r,
                      cardIds: r.cardIds.filter((id) => id !== c.id),
                    })),
                    benefits: wallet.benefits.filter((x) => x.cardId !== c.id),
                  }),
                )
            : undefined
        }
      />
    </form>
  )
}
export function BillForm({
  bill: b,
  initial,
  wallet,
  save,
}: {
  bill?: Bill
  initial?: string
  wallet: Wallet
  save: Submit
}) {
  const { act, busy, error } = useAction()
  const [cardId, setCard] = useState(b?.cardId || initial || wallet.cards[0].id)
  const card = wallet.cards.find((c) => c.id === cardId)!
  const [unit, setUnit] = useState(b?.currency || card.currency)
  const [dates, setDates] = useState(b ? { close: b.close, due: b.due } : billDates(card))
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const item: Bill = {
      id: b?.id || uid(),
      cardId,
      currency: unit,
      amount: minor(fd, 'amount', unit),
      ...dates,
      paid: fd.has('paid'),
    }
    void act(() => save({ ...wallet, bills: upsert(wallet.bills, item) }))
  }
  return (
    <form onSubmit={submit}>
      <div className="form-grid">
        <Field label="所属卡片" wide>
          <select
            value={cardId}
            onChange={(e) => {
              setCard(e.target.value)
              const c = wallet.cards.find((x) => x.id === e.target.value)!
              setUnit(c.currency)
              setDates(billDates(c))
            }}
          >
            {wallet.cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.bank} · {c.name} · {c.last4}
              </option>
            ))}
          </select>
        </Field>
        <Field label="账单金额">
          <input
            type="number"
            name="amount"
            required
            min={1 / scale(unit)}
            max={99999999999 / scale(unit)}
            step={1 / scale(unit)}
            defaultValue={b ? b.amount / scale(b.currency) : undefined}
            placeholder="0.00"
          />
        </Field>
        <Field label="账单币种">
          <UnitSelect value={unit} onChange={setUnit} />
        </Field>
        <Field label="出账日期">
          <input
            type="date"
            required
            value={dates.close}
            onChange={(e) =>
              setDates(e.target.value ? billDates(card, e.target.value) : { ...dates, close: '' })
            }
          />
        </Field>
        <Field label="到期还款日">
          <input
            type="date"
            required
            min={dates.close}
            value={dates.due}
            onChange={(e) => setDates({ ...dates, due: e.target.value })}
          />
        </Field>
        <label className="check-label full">
          <input type="checkbox" name="paid" defaultChecked={b?.paid} />
          这笔账单已还清
        </label>
      </div>
      <ErrorLine error={error} />
      <Footer
        busy={busy}
        remove={
          b
            ? () => act(() => save({ ...wallet, bills: wallet.bills.filter((x) => x.id !== b.id) }))
            : undefined
        }
      />
    </form>
  )
}
export function BenefitForm({
  benefit: b,
  initial,
  wallet,
  save,
}: {
  benefit?: Benefit
  initial?: string
  wallet: Wallet
  save: Submit
}) {
  const { act, busy, error } = useAction()
  const [kind, setKind] = useState<Benefit['kind']>(b?.kind || 'count')
  const [total, setTotal] = useState(b ? String(b.total / (b.kind === 'count' ? 1 : scale(b.kind))) : '')
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const factor = kind === 'count' ? 1 : scale(kind)
    const item: Benefit = {
      id: b?.id || uid(),
      cardId: get(fd, 'card'),
      name: get(fd, 'name'),
      kind,
      total: Math.round(Number(total) * factor),
      used: Math.round(Number(get(fd, 'used')) * factor),
      ends: get(fd, 'ends'),
    }
    void act(async () => {
      if (!item.name) throw new Error('请填写权益名称')
      await save({ ...wallet, benefits: upsert(wallet.benefits, item) })
    })
  }
  return (
    <form onSubmit={submit}>
      <div className="form-grid">
        <Field label="权益名称" wide>
          <input
            name="name"
            required
            maxLength={60}
            defaultValue={b?.name}
            placeholder="例如，机场贵宾厅"
          />
        </Field>
        <Field label="所属卡片" wide>
          <select name="card" defaultValue={b?.cardId || initial || wallet.cards[0].id}>
            {wallet.cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.bank} · {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="权益单位">
          <select value={kind} onChange={(e) => setKind(e.target.value as Benefit['kind'])}>
            <option value="count">次数</option>
            {currencies.map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        </Field>
        <Field label="到期日期">
          <input name="ends" type="date" required defaultValue={b?.ends || offset(30)} />
        </Field>
        <Field label="本期总额">
          <input
            type="number"
            min={kind === 'count' ? 1 : 1 / scale(kind)}
            max="999999999"
            step={kind === 'count' ? 1 : 1 / scale(kind)}
            required
            value={total}
            onChange={(e) => setTotal(e.target.value)}
          />
        </Field>
        <Field label="已使用">
          <input
            name="used"
            type="number"
            min="0"
            max={total || 0}
            step={kind === 'count' ? 1 : 1 / scale(kind)}
            required
            defaultValue={b ? b.used / (b.kind === 'count' ? 1 : scale(b.kind)) : 0}
          />
        </Field>
      </div>
      <ErrorLine error={error} />
      <Footer
        busy={busy}
        remove={
          b
            ? () =>
                act(() => save({ ...wallet, benefits: wallet.benefits.filter((x) => x.id !== b.id) }))
            : undefined
        }
      />
    </form>
  )
}
export function AccountForm({
  email,
  auth,
  logout,
}: {
  email: string
  auth: (m: 'login' | 'register', e: string, p: string, c: boolean) => Promise<void>
  logout: () => Promise<void>
}) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const { act, busy, error } = useAction()
  if (email)
    return (
      <div className="account-info">
        <Cloud />
        <h3>{email}</h3>
        <p>卡包已保存到服务器。在其他设备登录此账户即可同步。</p>
        <ErrorLine error={error} />
        <button className="secondary" disabled={busy} onClick={() => act(logout)}>
          退出登录
        </button>
      </div>
    )
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    void act(() => auth(mode, get(f, 'email'), String(f.get('password')), f.has('carry')))
  }
  return (
    <form onSubmit={submit}>
      <div className="auth-tabs">
        {(['login', 'register'] as const).map((m, i) => (
          <button key={m} type="button" className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
            {['登录', '注册'][i]}
          </button>
        ))}
      </div>
      <div className="form-grid">
        <Field wide label="邮箱">
          <input type="email" name="email" required autoComplete="email" />
        </Field>
        <Field wide label="密码">
          <input
            type="password"
            name="password"
            minLength={8}
            required
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            placeholder="至少 8 个字符"
          />
        </Field>
        {mode === 'register' && (
          <label className="check-label full">
            <input type="checkbox" name="carry" />
            将当前本地卡包复制到新账户
          </label>
        )}
      </div>
      <ErrorLine error={error} />
      <div className="form-footer">
        <span className="muted inline">
          <LockKeyhole size={14} />
          云端账户
        </span>
        <button disabled={busy} className="primary">
          {mode === 'login' ? '登录并同步' : '创建账户'}
        </button>
      </div>
    </form>
  )
}
export function CardFacts({ card }: { card: Card }) {
  return (
    <div className="facts">
      {[
        ['卡片尾号', card.last4 || '待补'],
        ['入账币种', [card.currency, ...(card.otherCurrencies || [])].join('、')],
        ['账单日', card.closeDay ? '每月 ' + card.closeDay + ' 日' : '待补'],
        ['还款日', card.dueDay ? '每月 ' + card.dueDay + ' 日' : '待补'],
        ['年费', card.feeUnknown ? '待核实' : money(card.fee, card.currency)],
        ['下次年费', card.feeDate || '—'],
      ].map(([k, v]) => (
        <div key={k}>
          <span>{k}</span>
          <strong>{v}</strong>
        </div>
      ))}
    </div>
  )
}
