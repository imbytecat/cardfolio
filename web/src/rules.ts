import { money } from './money.ts'
export type RuleCycle = 'once' | 'month' | 'year'
export type RuleLog = {
  id: string
  date: string
  count: number
  amount: number
  note: string
  expenseId: string
  confirmed: boolean
}
export type RuleDefinition = {
  name: string
  category: string
  cycle: RuleCycle
  start: string
  end: string
  currency: string
  unit: string
  count: number
  amount: number
  logic: 'any' | 'all'
  lifetimeCount?: number
  lifetimeAmount?: number
  terms: string
  source: string
}
export type Rule = RuleDefinition & { id: string; cardIds: string[]; logs: RuleLog[] }
export const categories = [
  '年费减免',
  '返现报销',
  '使用额度',
  '保险理赔',
  '新户任务',
  '会籍与积分',
  '服务资格',
]
function shiftMonth(start: string, months: number) {
  const [y, m, d] = start.split('-').map(Number)
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10)
}
export function rulePeriod(rule: Rule, date: string) {
  if (date < rule.start || (rule.end && date > rule.end)) return undefined
  if (rule.cycle === 'once') return { start: rule.start, end: rule.end }
  const every = rule.cycle === 'month' ? 1 : 12
  const [y, m] = rule.start.split('-').map(Number),
    [cy, cm] = date.split('-').map(Number)
  let months = Math.floor(((cy - y) * 12 + cm - m) / every) * every
  if (shiftMonth(rule.start, months) > date) months -= every
  const end = new Date(Date.parse(shiftMonth(rule.start, months + every)) - 86400000)
    .toISOString()
    .slice(0, 10)
  return { start: shiftMonth(rule.start, months), end: rule.end && rule.end < end ? rule.end : end }
}
export function ruleProgress(rule: Rule, date: string) {
  const period = rulePeriod(rule, date)
  const logs = period
    ? rule.logs.filter(
        (l) => l.date >= period.start && (!period.end || l.date <= period.end) && l.date <= date,
      )
    : []
  const count = logs.reduce((sum, e) => sum + e.count, 0),
    amount = logs.reduce((sum, e) => sum + e.amount, 0)
  const thresholds = [
    ...(rule.count ? [count >= rule.count] : []),
    ...(rule.amount ? [amount >= rule.amount] : []),
  ]
  const reached =
    thresholds.length > 0 &&
    (rule.logic === 'all' ? thresholds.every(Boolean) : thresholds.some(Boolean))
  const confirmed = logs.some((e) => e.confirmed)
  const all = rule.logs.filter((l) => l.date <= date)
  const totalCount = all.reduce((n, l) => n + l.count, 0),
    totalAmount = all.reduce((n, l) => n + l.amount, 0)
  const full = Boolean(
    (rule.lifetimeCount && totalCount >= rule.lifetimeCount) ||
    (rule.lifetimeAmount && totalAmount >= rule.lifetimeAmount),
  )
  const lifetime = [
    ...(rule.lifetimeCount ? ['累计 ' + totalCount + ' / ' + rule.lifetimeCount + ' ' + rule.unit] : []),
    ...(rule.lifetimeAmount
      ? ['累计 ' + money(totalAmount, rule.currency) + ' / ' + money(rule.lifetimeAmount, rule.currency)]
      : []),
  ].join(' · ')
  const status = !period
    ? date < rule.start
      ? '尚未开始'
      : '已结束'
    : full
      ? '已达累计上限'
      : confirmed
        ? '本期已确认'
        : reached
          ? '已达标 · 待确认'
          : '跟踪中'
  const targets = [
    ...(rule.count ? [count + ' / ' + rule.count + ' ' + rule.unit] : []),
    ...(rule.amount ? [money(amount, rule.currency) + ' / ' + money(rule.amount, rule.currency)] : []),
  ]
  return {
    period,
    count,
    amount,
    status,
    lifetime,
    targets: targets.join(rule.logic === 'all' ? ' 且 ' : ' 或 '),
  }
}
