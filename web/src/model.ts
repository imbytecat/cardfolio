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
export function demo(): Wallet {
  const dates = [offset(3), offset(8), offset(15)]
  const cards: Card[] = [
    {
      id: 'cmb',
      name: '经典白金信用卡',
      bank: '招商银行',
      last4: '8826',
      region: 'CN',
      currency: 'CNY',
      network: 'UnionPay',
      color: 'forest',
      closeDay: 10,
      dueDay: Number(dates[0].slice(-2)),
      fee: 360000,
      feeDate: offset(82),
      feeNote: '示例：可用积分抵扣年费',
    },
    {
      id: 'chase',
      name: 'Sapphire Preferred',
      bank: 'Chase',
      last4: '4092',
      region: 'US',
      currency: 'USD',
      network: 'Visa',
      color: 'ocean',
      closeDay: 14,
      dueDay: Number(dates[1].slice(-2)),
      fee: 9500,
      feeDate: offset(114),
      feeNote: '',
    },
    {
      id: 'amex',
      name: 'Gold Card',
      bank: 'American Express',
      last4: '1008',
      region: 'US',
      currency: 'USD',
      network: 'Amex',
      color: 'clay',
      closeDay: 18,
      dueDay: Number(dates[2].slice(-2)),
      fee: 32500,
      feeDate: offset(170),
      feeNote: '',
    },
  ]
  return {
    ...empty(),
    cards,
    bills: cards.map((c, i) => ({
      id: 'bill-' + i,
      cardId: c.id,
      currency: c.currency,
      amount: [862450, 98425, 30000][i],
      close: offset([-17, -15, -10][i]),
      due: dates[i],
      paid: false,
    })),
    benefits: [
      {
        id: 'lounge',
        cardId: 'cmb',
        name: '机场贵宾厅',
        kind: 'count',
        total: 6,
        used: 2,
        ends: offset(92),
      },
      {
        id: 'dining',
        cardId: 'amex',
        name: '餐饮报销',
        kind: 'USD',
        total: 12000,
        used: 7000,
        ends: offset(33),
      },
      {
        id: 'hotel',
        cardId: 'chase',
        name: '酒店住宿抵扣',
        kind: 'USD',
        total: 5000,
        used: 0,
        ends: offset(114),
      },
    ],
  }
}

export function usedText(b: Benefit) {
  return (
    benefitValue(b.used, b.kind) +
    ' / ' +
    benefitValue(b.total, b.kind) +
    (b.kind === 'count' ? ' 次' : '')
  )
}
export function isSampleCard(c: Card) {
  return ['cmb', 'chase', 'amex'].includes(c.id)
}
