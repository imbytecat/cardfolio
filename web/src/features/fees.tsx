import { CalendarClock } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { CardFace } from '@/components/card-face'
import { useEditor } from '@/components/editor-context'
import { EmptyState, PageHeader, Panel, StatusBadge, ToneBadge } from '@/components/page'
import { Button } from '@/components/ui/button'
import { useWallet } from '@/lib/api'
import { feeDates } from '@/lib/billing'
import { daysUntil, formatShort, today } from '@/lib/dates'
import { money } from '@/lib/money'
import { outcomeName, type Card } from '@/lib/model'
import { needText, progress, statusOf } from '@/lib/perks'

function FeeRow({ card }: { card: Card }) {
  const wallet = useWallet()
  const open = useEditor()
  const fee = feeDates(card)
  const waivers = wallet.perks.filter((p) => p.cardIds.includes(card.id) && p.type === 'goal' && p.waivesFee)
  // Only ask for a record around the charge: a fee that just passed unrecorded, or one due within 60 days.
  const due =
    fee && card.fee !== 0
      ? !fee.last.record && daysUntil(fee.last.date) >= -60
        ? fee.last
        : !fee.next.record && daysUntil(fee.next.date) <= 60
          ? fee.next
          : null
      : null
  const recorded = fee?.next.record ?? fee?.last.record
  const days = fee ? daysUntil(fee.next.date) : null
  return (
    <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
      <Link to="/cards/$cardId" params={{ cardId: card.id }} className="flex min-w-0 flex-1 items-center gap-4">
        <CardFace card={card} className="w-20 shrink-0 shadow-sm" />
        <div className="min-w-0">
          <p className="truncate font-medium">
            {card.bank} {card.name}
          </p>
          <p className="truncate text-xs text-muted-foreground">{card.feeNote || (card.fee === 0 ? '免年费' : '未填写减免政策')}</p>
          {waivers.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {waivers.map((p) => {
                const pr = progress(p, wallet)
                const s = statusOf(p, pr)
                return <StatusBadge key={p.id} status={{ ...s, label: `${p.name}：${pr.reached || pr.done || pr.window.state !== 'active' ? s.label : needText(p, pr)}` }} />
              })}
            </div>
          )}
        </div>
      </Link>
      <div className="flex items-center gap-4 sm:justify-end">
        <div className="text-left sm:text-right">
          <p className="tabular font-semibold">{card.fee === null ? '待核实' : card.fee === 0 ? '免年费' : money(card.fee, card.currencies[0], { trim: true })}</p>
          {fee ? (
            <p className="text-xs text-muted-foreground">
              {formatShort(fee.next.date)} · {days === 0 ? '今天' : `${days} 天后`}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">未设置年费日</p>
          )}
        </div>
        {due ? (
          <Button size="sm" variant="outline" onClick={() => open({ kind: 'fee', card, date: due.date })}>
            记录结果
          </Button>
        ) : recorded ? (
          <button type="button" onClick={() => open({ kind: 'fee', card, date: (fee?.next.record ? fee.next : fee!.last).date })}>
            <ToneBadge tone={recorded.outcome === 'paid' ? 'muted' : 'ok'}>
              {(fee?.next.record ? '' : '上次') + outcomeName[recorded.outcome]}
            </ToneBadge>
          </button>
        ) : !fee ? (
          <Button size="sm" variant="ghost" onClick={() => open({ kind: 'card', card })}>
            设置
          </Button>
        ) : null}
      </div>
    </div>
  )
}

export function FeesPage() {
  const wallet = useWallet()
  const charged = wallet.cards.filter((c) => c.fee !== 0)
  const free = wallet.cards.filter((c) => c.fee === 0)
  const sorted = [...charged].sort((a, b) => (feeDates(a)?.next.date ?? '9999').localeCompare(feeDates(b)?.next.date ?? '9999'))
  const year = today().slice(0, 4)
  const totals = new Map<string, number>()
  for (const c of charged) if (c.fee) totals.set(c.currencies[0], (totals.get(c.currencies[0]) ?? 0) + c.fee)
  const waived = wallet.cards.flatMap((c) => c.feeLog).filter((r) => r.date.startsWith(year) && r.outcome !== 'paid').length

  return (
    <>
      <PageHeader
        title="年费"
        description={
          wallet.cards.length
            ? `标准年费合计 ${[...totals].map(([c, a]) => money(a, c, { trim: true })).join(' + ') || '—'} · ${year} 年已减免 ${waived} 次`
            : '跟踪每张卡的年费日、减免条件和处理结果'
        }
      />
      {!wallet.cards.length ? (
        <EmptyState icon={CalendarClock} title="还没有卡片" description="添加卡片并填写年费日后，扣费前 45 天会出现在总览的待办里。" />
      ) : (
        <div className="space-y-8">
          {sorted.length > 0 && <Panel className="divide-y overflow-hidden">{sorted.map((c) => <FeeRow key={c.id} card={c} />)}</Panel>}
          {free.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-[15px] font-semibold">免年费 · {free.length}</h2>
              <Panel className="divide-y overflow-hidden opacity-80">{free.map((c) => <FeeRow key={c.id} card={c} />)}</Panel>
            </section>
          )}
        </div>
      )}
    </>
  )
}
