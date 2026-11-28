import { getRouteApi } from '@tanstack/react-router'
import { CircleCheck, ReceiptText } from 'lucide-react'
import { CardChip } from '@/components/card-face'
import { useEditor } from '@/components/editor-context'
import { EmptyState, PageHeader, Panel, Section } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useUpdate, useWallet } from '@/lib/api'
import { cycleSpend, missingStatement } from '@/lib/billing'
import { formatShort, today } from '@/lib/dates'
import { money } from '@/lib/money'
import type { Bill, Card } from '@/lib/model'
import { BillBadge } from './tiles'

export function BillRow({ bill, card, showCard = true }: { bill: Bill; card: Card; showCard?: boolean }) {
  const open = useEditor()
  const { update, pending } = useUpdate()
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <button type="button" onClick={() => open({ kind: 'bill', bill })} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <div className="min-w-0 flex-1">
          {showCard && <CardChip card={card} className="text-sm" />}
          <p className="tabular mt-0.5 text-xs text-muted-foreground">
            {formatShort(bill.statement)} 出账 · {formatShort(bill.due)} 到期
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="tabular text-sm font-semibold">{money(bill.amount, bill.currency)}</p>
          <BillBadge bill={bill} />
        </div>
      </button>
      {!bill.paid && (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="标记已还"
          title="标记已还"
          disabled={pending}
          onClick={() => void update((w) => ({ ...w, bills: w.bills.map((b) => (b.id === bill.id ? { ...b, paid: true, paidOn: today() } : b)) }), '已标记还清')}
        >
          <CircleCheck />
        </Button>
      )}
    </div>
  )
}

/** Cards whose latest statement has closed without a recorded bill. */
export function MissingStatements({ cards }: { cards: Card[] }) {
  const wallet = useWallet()
  const open = useEditor()
  const missing = cards.flatMap((c) => {
    const m = missingStatement(c, wallet.bills)
    return m ? [{ card: c, ...m, spend: cycleSpend(c, wallet.expenses, m.statement, c.currencies[0]) }] : []
  })
  if (!missing.length) return null
  return (
    <Panel className="divide-y overflow-hidden border-dashed bg-muted/30 shadow-none">
      {missing.map((m) => (
        <div key={m.card.id} className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <CardChip card={m.card} className="text-sm" />
            <p className="mt-0.5 text-xs text-muted-foreground">
              {formatShort(m.statement)} 已出账{m.due && ` · ${formatShort(m.due)} 到期`}
              {m.spend.count > 0 ? ` · 本期已记 ${m.spend.count} 笔，合计 ${money(m.spend.amount, m.card.currencies[0])}` : ' · 金额待录入'}
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={() => open({ kind: 'bill', cardId: m.card.id, statement: m.statement })}>
            录入
          </Button>
        </div>
      ))}
    </Panel>
  )
}

const route = getRouteApi('/bills')

export function BillsPage() {
  const wallet = useWallet()
  const open = useEditor()
  const { tab = 'pending' } = route.useSearch()
  const navigate = route.useNavigate()
  const card = (id: string) => wallet.cards.find((c) => c.id === id)!
  const unpaid = wallet.bills.filter((b) => !b.paid)
  const shown = wallet.bills
    .filter((b) => tab === 'all' || b.paid === (tab === 'paid'))
    .sort((a, b) => (tab === 'pending' ? a.due.localeCompare(b.due) : b.due.localeCompare(a.due)))
  const totals = new Map<string, number>()
  for (const b of unpaid) totals.set(b.currency, (totals.get(b.currency) ?? 0) + b.amount)

  return (
    <>
      <PageHeader
        title="账单"
        description={unpaid.length ? `${unpaid.length} 笔待还 · ${[...totals].map(([c, a]) => money(a, c)).join(' + ')}` : '没有待还账单'}
        actions={
          <Button onClick={() => open({ kind: 'bill' })} disabled={!wallet.cards.length}>
            添加账单
          </Button>
        }
      />
      {!wallet.cards.length ? (
        <EmptyState icon={ReceiptText} title="还没有卡片" description="添加卡片并设置账单日后，这里会提示每期待录入的账单。" />
      ) : (
        <div className="space-y-8">
          <MissingStatements cards={wallet.cards} />
          <Section
            title={
              <Tabs value={tab} onValueChange={(v) => void navigate({ search: { tab: v as typeof tab } })}>
                <TabsList>
                  <TabsTrigger value="pending">待还 {unpaid.length || ''}</TabsTrigger>
                  <TabsTrigger value="paid">已还</TabsTrigger>
                  <TabsTrigger value="all">全部</TabsTrigger>
                </TabsList>
              </Tabs>
            }
          >
            {shown.length ? (
              <Panel className="divide-y overflow-hidden">
                {shown.map((b) => (
                  <BillRow key={b.id} bill={b} card={card(b.cardId)} />
                ))}
              </Panel>
            ) : (
              <p className="py-10 text-center text-sm text-muted-foreground">{tab === 'pending' ? '全部还清了' : '暂无账单'}</p>
            )}
          </Section>
        </div>
      )}
    </>
  )
}
