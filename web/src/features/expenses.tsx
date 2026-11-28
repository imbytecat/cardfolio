import { getRouteApi } from '@tanstack/react-router'
import { ShoppingBag, Webhook } from 'lucide-react'
import { CardChip } from '@/components/card-face'
import { useEditor } from '@/components/editor-context'
import { EmptyState, PageHeader, Panel } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useWallet } from '@/lib/api'
import { formatDate } from '@/lib/dates'
import { money } from '@/lib/money'
import type { Card, Expense } from '@/lib/model'

export function ExpenseRow({ expense, card, showCard = true }: { expense: Expense; card: Card; showCard?: boolean }) {
  const open = useEditor()
  const foreign = expense.from !== expense.to
  return (
    <button type="button" onClick={() => open({ kind: 'expense', expense })} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50">
      <div className="tabular w-10 shrink-0 text-center leading-tight">
        <div className="text-sm font-semibold">{formatDate(expense.date, 'd')}</div>
        <div className="text-[10px] text-muted-foreground">{formatDate(expense.date, 'EEE')}</div>
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 truncate text-sm font-medium">
          {expense.name}
          {expense.ref && (
            <span title="通过 API 推送" className="shrink-0 text-muted-foreground">
              <Webhook className="size-3.5" />
            </span>
          )}
        </p>
        {showCard ? <CardChip card={card} showBank={false} className="text-xs text-muted-foreground" /> : (
          <p className="text-xs text-muted-foreground">{expense.source === 'manual' ? '按账单入账金额' : expense.source === 'market' ? '参考汇率折算' : '本币消费'}</p>
        )}
      </div>
      <div className="shrink-0 text-right">
        <p className="tabular text-sm font-semibold">{money(expense.original, expense.from)}</p>
        {foreign && <p className="tabular text-xs text-muted-foreground">{(expense.source === 'market' ? '≈ ' : '') + money(expense.settled, expense.to)}</p>}
      </div>
    </button>
  )
}

const route = getRouteApi('/expenses')

export function ExpensesPage() {
  const wallet = useWallet()
  const open = useEditor()
  const { card = 'all' } = route.useSearch()
  const navigate = route.useNavigate()
  const list = wallet.expenses.filter((e) => card === 'all' || e.cardId === card).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
  const months = new Map<string, Expense[]>()
  for (const e of list) months.set(e.date.slice(0, 7), [...(months.get(e.date.slice(0, 7)) ?? []), e])
  const byId = (id: string) => wallet.cards.find((c) => c.id === id)!
  const selected = wallet.cards.find((c) => c.id === card)

  return (
    <>
      <PageHeader
        title="消费"
        description="原币和入账金额分开记录；达标任务会自动统计这里的消费"
        actions={
          <Button onClick={() => open({ kind: 'expense', cardId: selected?.id })} disabled={!wallet.cards.length}>
            记一笔
          </Button>
        }
      />
      {!wallet.expenses.length ? (
        <EmptyState icon={ShoppingBag} title="还没有消费记录" description="记录消费后，年费刷免、首刷礼这类任务的进度会自动更新。">
          <Button onClick={() => open({ kind: 'expense' })} disabled={!wallet.cards.length}>
            记一笔
          </Button>
        </EmptyState>
      ) : (
        <div className="space-y-8">
          <Select value={card} onValueChange={(v) => void navigate({ search: v === 'all' ? {} : { card: v as string } })}>
            <SelectTrigger className="w-full sm:w-72">
              <SelectValue>{() => (selected ? <CardChip card={selected} /> : '全部卡片')}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部卡片</SelectItem>
              {wallet.cards.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  <CardChip card={c} />
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {[...months].map(([month, rows]) => {
            const totals = new Map<string, number>()
            for (const e of rows) totals.set(e.to, (totals.get(e.to) ?? 0) + e.settled)
            return (
              <section key={month} className="space-y-3">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="text-[15px] font-semibold">{formatDate(month + '-01', 'yyyy年M月')}</h2>
                  <p className="tabular text-xs text-muted-foreground">
                    {rows.length} 笔 · {[...totals].map(([c, a]) => money(a, c)).join(' + ')}
                  </p>
                </div>
                <Panel className="divide-y overflow-hidden">
                  {rows.map((e) => (
                    <ExpenseRow key={e.id} expense={e} card={byId(e.cardId)} />
                  ))}
                </Panel>
              </section>
            )
          })}
          {!list.length && <p className="py-10 text-center text-sm text-muted-foreground">这张卡还没有消费记录</p>}
        </div>
      )}
    </>
  )
}
