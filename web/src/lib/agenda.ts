import { feeDates, statementPrompts } from './billing'
import { daysUntil, today, type ISODate } from './dates'
import { money } from './money'
import type { Card, Wallet } from './model'
import { measure, needText, progress } from './perks'

type AgendaKind = 'bill' | 'statement' | 'quota' | 'goal' | 'fee'
export type AgendaItem = {
  key: string
  kind: AgendaKind
  date: ISODate
  title: string
  detail: string
  card?: Card
  tone: 'danger' | 'warn' | 'info' | 'muted'
  /** What the row links to. */
  target: { cardId?: string; billId?: string; perkId?: string }
}

/** Everything that needs attention soon, oldest first. */
export function agenda(w: Wallet, on: ISODate = today()): AgendaItem[] {
  const card = (id: string) => w.cards.find((c) => c.id === id)
  const items: AgendaItem[] = []

  for (const b of w.bills) {
    const days = daysUntil(b.due, on)
    if (b.paid || days > 21) continue
    items.push({
      key: 'bill-' + b.id, kind: 'bill', date: b.due, card: card(b.cardId),
      title: '还款 ' + money(b.amount, b.currency),
      detail: days < 0 ? `已逾期 ${-days} 天` : days === 0 ? '今天到期' : `${days} 天后到期`,
      tone: days <= 0 ? 'danger' : days <= 3 ? 'warn' : 'info',
      target: { billId: b.id },
    })
  }
  for (const p of statementPrompts(w, on)) {
    if (daysUntil(p.statement, on) < -20) continue
    items.push({
      key: 'statement-' + p.card.id, kind: 'statement', date: p.statement, card: p.card,
      title: '录入本期账单',
      detail: p.spend.length ? `本期已记 ${p.spend.reduce((n, s) => n + s.count, 0)} 笔，合计 ${p.spend.map((s) => money(s.amount, s.currency)).join(' + ')}` : '账单日已过，金额待补',
      tone: 'muted', target: { cardId: p.card.id },
    })
  }
  for (const c of w.cards) {
    const fee = feeDates(c, on)
    if (fee && c.fee !== 0 && !fee.next.record && daysUntil(fee.next.date, on) <= 45) {
      items.push({
        key: 'fee-' + c.id, kind: 'fee', date: fee.next.date, card: c,
        title: c.fee === null ? '年费待核实' : '年费 ' + money(c.fee, c.currencies[0]),
        detail: `${daysUntil(fee.next.date, on)} 天后扣费`, tone: 'warn', target: { cardId: c.id },
      })
    }
  }
  for (const p of w.perks) {
    if (p.type === 'info') continue
    const pr = progress(p, w, on)
    if (pr.window.state !== 'active' || pr.daysLeft === null) continue
    const first = card(p.cardIds[0])
    if (p.type === 'quota' && !pr.exhausted && pr.daysLeft <= 14) {
      items.push({
        key: 'perk-' + p.id, kind: 'quota', date: pr.window.end, card: first,
        title: p.name, detail: `剩 ${measure(p, pr.left)} · ${pr.resets ? '到期清零' : '即将到期'}`,
        tone: 'warn', target: { perkId: p.id },
      })
    }
    if (p.type === 'goal' && !pr.done && (pr.reached || pr.daysLeft <= 45)) {
      items.push({
        key: 'perk-' + p.id, kind: 'goal', date: pr.window.end, card: first, title: p.name,
        detail: pr.reached ? '已达标，确认后标记兑现' : needText(p, pr),
        tone: pr.reached ? 'info' : pr.daysLeft <= 14 ? 'danger' : 'warn',
        target: { perkId: p.id },
      })
    }
  }
  return items.sort((a, b) => a.date.localeCompare(b.date))
}
