import { dayInMonth, daysUntil, formatShort, fromISO, shiftDays, today, type ISODate } from './dates'
import type { Bill, Card, Expense, FeeRecord } from './model'

/** The most recent statement date on or before `on`, or '' when the statement day is unknown. */
export function lastStatement(card: Pick<Card, 'statementDay'>, on: ISODate = today()): ISODate {
  if (!card.statementDay) return ''
  const d = fromISO(on)
  const current = dayInMonth(d.getFullYear(), d.getMonth(), card.statementDay)
  return current <= on ? current : dayInMonth(d.getFullYear(), d.getMonth() - 1, card.statementDay)
}

/** Payment due date for a statement, from either a fixed day or a grace period. */
export function dueAfter(card: Pick<Card, 'dueDay' | 'dueMode'>, statement: ISODate): ISODate {
  if (!card.dueDay || !statement) return ''
  if (card.dueMode === 'after') return shiftDays(statement, card.dueDay)
  const d = fromISO(statement)
  const same = dayInMonth(d.getFullYear(), d.getMonth(), card.dueDay)
  return same > statement ? same : dayInMonth(d.getFullYear(), d.getMonth() + 1, card.dueDay)
}

/** A statement that has closed but has no bill recorded yet, if any. */
export function missingStatement(card: Card, bills: Bill[], on: ISODate = today()) {
  const statement = lastStatement(card, on)
  if (!statement || bills.some((b) => b.cardId === card.id && b.statement === statement)) return null
  return { statement, due: dueAfter(card, statement) }
}

type FeeOccurrence = { date: ISODate; record?: FeeRecord }
/** The annual fee occurrences around `on`: the next one, and the previous one if unrecorded. */
export function feeDates(card: Card, on: ISODate = today()): { next: FeeOccurrence; last: FeeOccurrence } | null {
  if (!card.anniversary) return null
  const a = fromISO(card.anniversary)
  const occurrence = (year: number) => dayInMonth(year, a.getMonth(), a.getDate())
  let year = fromISO(on).getFullYear()
  if (occurrence(year) < on) year += 1
  const next = occurrence(year)
  const last = occurrence(year - 1)
  const find = (date: ISODate) => card.feeLog.find((r) => r.date === date)
  return { next: { date: next, record: find(next) }, last: { date: last, record: find(last) } }
}

/** Due-date label and tone for a bill. */
export function dueTone(b: Bill): { label: string; tone: 'danger' | 'warn' | 'info' | 'muted' | 'ok' } {
  if (b.paid) return { label: b.paidOn ? `${formatShort(b.paidOn)} 已还` : '已还清', tone: 'ok' }
  const d = daysUntil(b.due)
  if (d < 0) return { label: `逾期 ${-d} 天`, tone: 'danger' }
  if (d === 0) return { label: '今天到期', tone: 'danger' }
  return { label: `${d} 天后到期`, tone: d <= 3 ? 'warn' : d <= 10 ? 'info' : 'muted' }
}

/** The statement cycle closing on `statement`: from the day after the previous statement. */
export function cycleOf(card: Pick<Card, 'statementDay'>, statement: ISODate): { start: ISODate; end: ISODate } | null {
  if (!card.statementDay || !statement) return null
  return { start: shiftDays(lastStatement(card, shiftDays(statement, -1)), 1), end: statement }
}

/** Recorded spending in one statement cycle and settlement currency, to suggest a bill amount. */
export function cycleSpend(card: Pick<Card, 'id' | 'statementDay'>, expenses: Expense[], statement: ISODate, currency: string) {
  const cycle = cycleOf(card, statement)
  const rows = cycle ? expenses.filter((e) => e.cardId === card.id && e.to === currency && e.date >= cycle.start && e.date <= cycle.end) : []
  return { cycle, count: rows.length, amount: rows.reduce((n, e) => n + e.settled, 0) }
}
