import { useState } from 'react'
import { ArrowRightLeft } from 'lucide-react'
import { CardSelect, CurrencySelect, DatePicker, MoneyInput } from '@/components/pickers'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useRates, useUpdate, useWallet } from '@/lib/api'
import { today } from '@/lib/dates'
import { amountInput, convert, decimalRate, money, parseAmount, rateFor } from '@/lib/money'
import { uid, upsert, type Expense } from '@/lib/model'
import { cn } from '@/lib/utils'
import { FormBody, FormField, FormFooter, FormRow } from './shared'

export function ExpenseForm({ expense, cardId, onDone }: { expense?: Expense; cardId?: string; onDone: () => void }) {
  const wallet = useWallet()
  const { update, pending } = useUpdate()
  const recent = [...wallet.expenses].sort((a, b) => b.date.localeCompare(a.date))
  const [card, setCard] = useState(expense?.cardId ?? cardId ?? recent[0]?.cardId ?? wallet.cards[0].id)
  const current = wallet.cards.find((c) => c.id === card) ?? wallet.cards[0]
  const [from, setFrom] = useState(expense?.from ?? current.currencies[0])
  const [chosenTo, setTo] = useState(expense?.to ?? '')
  const [amount, setAmount] = useState(expense ? amountInput(expense.original, expense.from) : '')
  const [date, setDate] = useState(expense?.date ?? today())
  const [name, setName] = useState(expense?.name ?? '')
  const [actual, setActual] = useState(expense?.source === 'manual' ? amountInput(expense.settled, expense.to) : '')
  const [error, setError] = useState('')

  const to = current.currencies.includes(chosenTo) ? chosenTo : current.currencies.includes(from) ? from : current.currencies[0]
  const foreign = from !== to
  const saved = expense?.source === 'market' && expense.from === from && expense.to === to && expense.date === date ? expense : undefined
  const rates = useRates(from, date, foreign && !saved)
  const quote = rates.data?.[to]
  const original = parseAmount(amount, from)
  const manual = actual.trim() ? parseAmount(actual, to) : null
  const marketRate = saved?.rate ?? (quote ? decimalRate(quote.rate) : '')
  const estimate = original && marketRate ? convert(original, from, to, marketRate) : NaN
  const quick = [...new Set([...current.currencies, ...recent.map((e) => e.from)])].slice(0, 5)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (!name.trim()) return setError('请填写消费说明')
    if (!original) return setError('请输入消费金额')
    let entry: Omit<Expense, 'id' | 'cardId' | 'name' | 'date' | 'from' | 'to' | 'original'>
    if (!foreign) entry = { settled: original, rate: '1', rateDate: date, source: 'same' }
    else if (actual.trim()) {
      const rate = manual === null ? null : rateFor(original, manual, from, to)
      if (!rate || manual === null) return setError('入账金额无法对应有效汇率，请检查')
      entry = { settled: manual, rate, rateDate: date, source: 'manual' }
    } else if (marketRate && Number.isFinite(estimate)) {
      entry = { settled: estimate, rate: marketRate, rateDate: saved?.rateDate ?? quote?.date ?? date, source: 'market' }
    } else return setError('暂无参考汇率，请填写账单上的实际入账金额')
    const next: Expense = { ...(expense?.ref && { ref: expense.ref }), id: expense?.id ?? uid(), cardId: current.id, name: name.trim(), date, from, to, original, ...entry }
    await update((w) => ({ ...w, expenses: upsert(w.expenses, next) }), expense ? '消费已更新' : '已记一笔')
    onDone()
  }

  const remove = expense
    ? async () => {
        await update(
          (w) => ({
            ...w,
            expenses: w.expenses.filter((x) => x.id !== expense.id),
            perks: w.perks.map((p) => (p.excluded.includes(expense.id) ? { ...p, excluded: p.excluded.filter((id) => id !== expense.id) } : p)),
          }),
          '消费已删除',
        )
        onDone()
      }
    : undefined

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" noValidate>
      <FormBody>
        <FormField label="付款卡片">
          <CardSelect
            cards={wallet.cards}
            value={current.id}
            onChange={(id) => {
              setCard(id)
              setTo('')
              setActual('')
            }}
          />
        </FormField>
        <FormField label="消费金额" htmlFor="amount">
          <div className="flex gap-2">
            <CurrencySelect compact value={from} onChange={(c) => { setFrom(c); setActual('') }} className="w-24 shrink-0" />
            <MoneyInput id="amount" value={amount} onChange={setAmount} currency={from} />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {quick.map((c) => (
              <button
                type="button"
                key={c}
                onClick={() => { setFrom(c); setActual('') }}
                className={cn('rounded-full px-2.5 py-0.5 text-xs transition-colors', c === from ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground')}
              >
                {c}
              </button>
            ))}
          </div>
        </FormField>
        {current.currencies.length > 1 && (
          <FormField label="入账账户" hint="多币种卡按哪个币种账户入账">
            <ToggleGroup value={[to]} onValueChange={(x) => x[0] && (setTo(x[0] as string), setActual(''))} variant="outline" size="sm" spacing={0}>
              {current.currencies.map((c) => (
                <ToggleGroupItem key={c} value={c}>
                  {c}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </FormField>
        )}
        <FormRow>
          <FormField label="消费日期">
            <DatePicker value={date} onChange={(d) => d && setDate(d)} max={today()} />
          </FormField>
          <FormField label="说明" htmlFor="name">
            <Input id="name" list="expense-names" value={name} onChange={(e) => setName(e.target.value)} placeholder="例如 东京晚餐" />
            <datalist id="expense-names">
              {[...new Set(recent.map((x) => x.name))].slice(0, 20).map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </FormField>
        </FormRow>
        {foreign && (
          <div className="space-y-3 rounded-2xl bg-muted/50 p-4">
            <div className="flex items-center gap-2 text-sm">
              <ArrowRightLeft className="size-4 text-muted-foreground" />
              <span className="text-muted-foreground">折合 {to}</span>
              <span className="tabular ml-auto font-medium">
                {manual !== null && actual.trim() ? money(manual, to) : Number.isFinite(estimate) ? '≈ ' + money(estimate, to) : rates.isFetching ? <Spinner /> : '—'}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {marketRate
                ? `参考汇率 1 ${from} = ${marketRate} ${to}（${saved?.rateDate ?? quote?.date ?? date}，Frankfurter）`
                : rates.isFetching ? '正在查询消费日汇率…' : '该币种暂无参考汇率，请填写实际入账金额。'}
            </p>
            <FormField label="实际入账金额（选填）" htmlFor="actual" hint="填写账单上的金额后，按实际汇率记录">
              <MoneyInput id="actual" value={actual} onChange={setActual} currency={to} placeholder={Number.isFinite(estimate) ? amountInput(estimate, to) : '0.00'} />
            </FormField>
          </div>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </FormBody>
      <FormFooter pending={pending} submitLabel={expense ? '保存' : '记录'} onDelete={remove} />
    </form>
  )
}
