import { addDays, addMonths, differenceInCalendarDays, format, isValid, parse } from 'date-fns'
import { zhCN } from 'date-fns/locale'

/** All dates are plain `YYYY-MM-DD` strings in the user's local calendar. */
export type ISODate = string

const ISO = 'yyyy-MM-dd'
export const toISO = (d: Date): ISODate => format(d, ISO)
export const fromISO = (s: ISODate) => parse(s, ISO, new Date(2000, 0, 1))
export const today = (): ISODate => toISO(new Date())
export const isISODate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && isValid(fromISO(s)) && toISO(fromISO(s)) === s

export const shiftDays = (s: ISODate, n: number) => toISO(addDays(fromISO(s), n))
/** Month arithmetic clamps to the last day (Jan 31 + 1 month = Feb 28/29). */
export const shiftMonths = (s: ISODate, n: number) => toISO(addMonths(fromISO(s), n))
const daysBetween = (from: ISODate, to: ISODate) => differenceInCalendarDays(fromISO(to), fromISO(from))
export const daysUntil = (s: ISODate, from: ISODate = today()) => daysBetween(from, s)

/** The given day in a month, clamped to the month's length. */
export function dayInMonth(year: number, monthIndex: number, day: number): ISODate {
  const first = new Date(year, monthIndex, 1)
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  return toISO(new Date(first.getFullYear(), first.getMonth(), Math.min(day, last)))
}

export const formatDate = (s: ISODate, pattern = 'M月d日') => format(fromISO(s), pattern, { locale: zhCN })
export const formatFullDate = (s: ISODate) => formatDate(s, 'yyyy年M月d日')
export function formatShort(s: ISODate, from: ISODate = today()) {
  return s.slice(0, 4) === from.slice(0, 4) ? formatDate(s) : formatDate(s, 'yyyy年M月d日')
}
/** “今天 / 明天 / 3 天后 / 2 天前” */
export function relativeDays(s: ISODate, from: ISODate = today()) {
  const d = daysUntil(s, from)
  if (d === 0) return '今天'
  if (d === 1) return '明天'
  if (d === -1) return '昨天'
  return d > 0 ? `${d} 天后` : `${-d} 天前`
}
