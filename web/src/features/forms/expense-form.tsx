import { useState } from 'react'
import { ArrowRightLeft } from 'lucide-react'
import { CardSelect, CurrencySelect, DatePicker, MoneyInput } from '@/components/pickers'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useRates, useUpdate, useWallet } from '@/lib/api'
import { today } from '@/lib/dates'
import { amountInput, convert, decimalRate, money, parseAmount, rateFor } from '@/lib/money'
import { PersonDot } from '@/components/person-avatar'
import { uid, upsert, type Expense, type Share } from '@/lib/model'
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
  const share = expense?.shares?.[0]
  const [person, setPerson] = useState(share?.personId ?? '')
  const [partial, setPartial] = useState(!!share && share.amount < expense!.settled)
  const [shareAmount, setShareAmount] = useState(share && expense && share.amount < expense.settled ? amountInput(share.amount, expense.to) : '')
  const [error, setError] = useState('')
  const people = wallet.split.enabled ? wallet.split.people : []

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
    let shares: Share[] | undefined
    if (person && people.some((p) => p.id === person)) {
      const owed = partial ? parseAmount(shareAmount, to) : entry.settled
      if (!owed || owed > entry.settled) return setError(`分账金额须大于 0，且不超过入账金额 ${money(entry.settled, to)}`)
      shares = [{ personId: person, amount: owed }]
    } else if (!people.length && expense?.shares) shares = expense.shares // the feature is off: keep existing shares untouched
    const next: Expense = {
      ...(expense?.ref && { ref: expense.ref }),
      id: expense?.id ?? uid(), cardId: current.id, name: name.trim(), date, from, to, original, ...entry,
      ...(shares && { shares }),
    }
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
            <FormField
              label={marketRate || rates.isFetching ? '实际入账金额（选填）' : '实际入账金额'}
              htmlFor="actual"
              hint={marketRate || rates.isFetching ? '填写账单上的金额后，按实际汇率记录' : '查不到参考汇率，请填写账单上的入账金额'}
            >
              <MoneyInput id="actual" value={actual} onChange={setActual} currency={to} placeholder={Number.isFinite(estimate) ? amountInput(estimate, to) : '0.00'} />
            </FormField>
          </div>
        )}
        {people.length > 0 && (
          <FormField label="分账" hint={person ? '划给成员的金额会计入 TA 的待还' : '副卡或代付的消费可以划给成员'}>
            <ToggleGroup value={[person || 'none']} onValueChange={(v) => v[0] && setPerson(v[0] === 'none' ? '' : (v[0] as string))} variant="outline" spacing={1.5} className="flex-wrap">
              <ToggleGroupItem value="none" className="rounded-full px-3">
                不分账
              </ToggleGroupItem>
              {people.map((p) => (
                <ToggleGroupItem key={p.id} value={p.id} className="gap-1.5 rounded-full px-3">
                  <PersonDot person={p} />
                  {p.name}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            {person && (
              <div className="flex flex-wrap items-center gap-2">
                <ToggleGroup value={[partial ? 'part' : 'all']} onValueChange={(v) => v[0] && setPartial(v[0] === 'part')} variant="outline" size="sm" spacing={0}>
                  <ToggleGroupItem value="all">全部金额</ToggleGroupItem>
                  <ToggleGroupItem value="part">部分金额</ToggleGroupItem>
                </ToggleGroup>
                {partial && (
                  <div className="w-40">
                    <MoneyInput value={shareAmount} onChange={setShareAmount} currency={to} placeholder={`${to} 金额`} />
                  </div>
                )}
              </div>
            )}
          </FormField>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </FormBody>
      <FormFooter pending={pending} submitLabel={expense ? '保存' : '记录'} onDelete={remove} />
    </form>
  )
}
