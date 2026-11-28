import type { ProductTemplate } from './templates.ts'
import type { Rule } from './rules.ts'
import { money } from './money.ts'
import type { Currency } from './money.ts'
export { symbol, number, money } from './money.ts'
export type { Currency } from './money.ts'
export type Color = 'forest' | 'ocean' | 'clay'
export type Card = {
  product?: string
  feeUnknown?: boolean
  id: string
  art?: string
  image?: string
  artSource?: string
  name: string
  bank: string
  last4: string
  region: string
  otherCurrencies?: string[]
  currency: Currency
  network: 'Visa' | 'Mastercard' | 'Amex' | 'UnionPay' | 'Other'
  color: Color
  closeDay: number
  dueDay: number
  fee: number
  feeDate: string
  feeNote: string
}
export type Bill = {
  id: string
  cardId: string
  currency: Currency
  amount: number
  close: string
  due: string
  paid: boolean
}
export type Benefit = {
  id: string
  cardId: string
  name: string
  kind: Currency | 'count'
  total: number
  used: number
  ends: string
}
export type Expense = {
  id: string
  cardId: string
  name: string
  date: string
  from: Currency
  to: Currency
  original: number
  settled: number
  rate: string
  rateDate: string
  source: 'same' | 'manual' | 'Frankfurter'
}
export type Wallet = {
  templates: ProductTemplate[]
  rules: Rule[]
  expenses: Expense[]
  homeCurrency: Currency
  cards: Card[]
  bills: Bill[]
  benefits: Benefit[]
}
export type Page = 'overview' | 'cards' | 'bills' | 'benefits' | 'fees' | 'expenses'
export const empty = (): Wallet => ({
  templates: [],
  rules: [],
  cards: [],
  bills: [],
  benefits: [],
  expenses: [],
  homeCurrency: 'CNY',
})
export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
export function iso(d: Date) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export function offset(days: number) {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return iso(d)
}
export function daysUntil(date: string) {
  return Math.round((Date.parse(date) - Date.parse(offset(0))) / 86400000)
}
export function shortDate(date: string) {
  const [, m, d] = date.split('-')
  return Number(m) + '月' + Number(d) + '日'
}
export function nextFee(date: string) {
  const [y, m, d] = date.split('-').map(Number)
  return iso(new Date(y + 1, m - 1, Math.min(d, new Date(y + 1, m, 0).getDate())))
}
export function inMonth(year: number, month: number, day: number) {
  return new Date(year, month, Math.min(day, new Date(year, month + 1, 0).getDate()))
}
export function billDates(card: Card, close?: string) {
  if (!card.closeDay && !close) return { close: '', due: '' }
  const today = new Date()
  let statement = inMonth(today.getFullYear(), today.getMonth(), card.closeDay)
  if (iso(statement) > iso(today))
    statement = inMonth(today.getFullYear(), today.getMonth() - 1, card.closeDay)
  if (close) statement = new Date(close + 'T12:00:00')
  if (!card.dueDay) return { close: iso(statement), due: '' }
  const month = statement.getMonth()
  let due = inMonth(statement.getFullYear(), month, card.dueDay)
  if (iso(due) <= iso(statement)) due = inMonth(statement.getFullYear(), month + 1, card.dueDay)
  return { close: iso(statement), due: iso(due) }
}
export const benefitValue = (n: number, kind: Benefit['kind']) =>
  kind === 'count' ? String(n) : money(n, kind).replace(/\.0+$/, '')
export function usedText(b: Benefit) {
  return (
    benefitValue(b.used, b.kind) +
    ' / ' +
    benefitValue(b.total, b.kind) +
    (b.kind === 'count' ? ' 次' : '')
  )
}
