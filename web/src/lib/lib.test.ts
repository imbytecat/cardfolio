import { describe, expect, test } from 'vitest'
import { agenda } from './agenda'
import { billsFromPrompt, cycleOf, cycleSpend, dueAfter, feeDates, lastStatement, missingStatement, statementPrompts } from './billing'
import { amountInput, convert, decimalRate, money, parseAmount, rateFor } from './money'
import { blankCard, blankSpec, emptyWallet, normalize, perkFromSpec, type Card, type Expense, type Perk, type Wallet } from './model'
import { cardYear, needText, periodAt, progress, ruleText, statusOf, suggestIcon, windowOf, yearValue } from './perks'
import { assign, balances, ledger, removePerson } from './split'
import { cardFromTemplate, parseTemplates, perksFromTemplate, templateFromCard } from './templates'

const card = (patch: Partial<Card> = {}): Card => ({ ...blankCard(), id: 'c1', bank: '工商银行', name: '白金', ...patch })
const expense = (patch: Partial<Expense>): Expense => ({
  id: 'e', cardId: 'c1', name: '消费', date: '2026-05-01', from: 'CNY', to: 'CNY',
  original: 10000, settled: 10000, rate: '1', rateDate: '2026-05-01', source: 'same', ...patch,
})
const perk = (patch: Partial<Perk>): Perk => ({ ...perkFromSpec(blankSpec('quota', 'CNY'), ['c1'], '2026-01-01'), name: '权益', ...patch })
const wallet = (patch: Partial<Wallet>): Wallet => ({ ...emptyWallet(), cards: [card()], ...patch })

describe('money', () => {
  test('parses and formats by minor units', () => {
    expect(parseAmount('1,234.5', 'CNY')).toBe(123450)
    expect(parseAmount('1.234', 'KWD')).toBe(1234)
    expect(parseAmount('1.5', 'JPY')).toBeNull()
    expect(parseAmount('12.345', 'USD')).toBeNull()
    expect(parseAmount('-3', 'USD')).toBeNull()
    expect(money(123450, 'CNY')).toBe('¥1,234.50')
    expect(money(200000, 'CNY', { trim: true })).toBe('¥2,000')
    expect(money(1234, 'KWD')).toBe('KWD 1.234')
    expect(amountInput(123450, 'CNY')).toBe('1234.5')
  })
  test('converts exactly with half-up rounding', () => {
    expect(convert(1000, 'JPY', 'KWD', '0.00215')).toBe(2150)
    expect(convert(101, 'USD', 'EUR', '0.5')).toBe(51)
    expect(convert(12800, 'JPY', 'USD', '0.006666')).toBe(8532)
    expect(Number.isNaN(convert(100, 'CNY', 'USD', '0'))).toBe(true)
    expect(decimalRate(150)).toBe('150')
    expect(decimalRate(0.0066660000001)).toBe('0.006666')
  })
  test('derives a rate that reproduces the billed amount', () => {
    for (const [original, settled, from, to] of [[12800, 8532, 'JPY', 'USD'], [999, 1, 'USD', 'KWD'], [1, 15000, 'USD', 'JPY'], [33333, 4321, 'HKD', 'USD']] as const) {
      const rate = rateFor(original, settled, from, to)
      expect(rate).not.toBeNull()
      expect(convert(original, from, to, rate!)).toBe(settled)
    }
  })
})

describe('billing', () => {
  test('statement and due dates clamp to month ends', () => {
    expect(lastStatement({ statementDay: 31 }, '2024-02-29')).toBe('2024-02-29')
    expect(lastStatement({ statementDay: 5 }, '2026-11-04')).toBe('2026-10-05')
    expect(dueAfter({ dueDay: 31, dueMode: 'day' }, '2024-01-31')).toBe('2024-02-29')
    expect(dueAfter({ dueDay: 2, dueMode: 'day' }, '2024-12-30')).toBe('2025-01-02')
    expect(dueAfter({ dueDay: 18, dueMode: 'after' }, '2026-11-05')).toBe('2026-11-23')
  })
  test('missing statements and fee occurrences', () => {
    const c = card({ statementDay: 5, dueDay: 25, anniversary: '2024-02-29', fee: 200000 })
    expect(missingStatement(c, [], '2026-11-10')).toEqual({ statement: '2026-11-05', due: '2026-11-25' })
    const bill = { id: 'b', cardId: 'c1', currency: 'CNY', amount: 1, statement: '2026-11-05', due: '2026-11-25', paid: false, paidOn: '' }
    expect(missingStatement(c, [bill], '2026-11-10')).toBeNull()
    expect(feeDates(c, '2026-03-01')).toEqual({ next: { date: '2027-02-28' }, last: { date: '2026-02-28' } })
    expect(feeDates(c, '2028-02-29')?.next.date).toBe('2028-02-29')
    const paid = { ...c, feeLog: [{ date: '2026-02-28', outcome: 'waived' as const, amount: 0 }] }
    expect(feeDates(paid, '2026-03-01')?.last.record?.outcome).toBe('waived')
  })
})

describe('perk periods', () => {
  test('anchored periods keep month-end anchors and calendar boundaries', () => {
    expect(periodAt('2026-01-31', 'month', '2026-02-27')).toEqual({ start: '2026-01-31', end: '2026-02-27' })
    expect(periodAt('2026-01-31', 'month', '2026-02-28')).toEqual({ start: '2026-02-28', end: '2026-03-30' })
    expect(periodAt('2026-01-31', 'month', '2026-03-31')).toEqual({ start: '2026-03-31', end: '2026-04-29' })
    expect(periodAt('2000-01-01', 'quarter', '2026-05-20')).toEqual({ start: '2026-04-01', end: '2026-06-30' })
    expect(periodAt('2000-01-01', 'half', '2026-12-31')).toEqual({ start: '2026-07-01', end: '2026-12-31' })
    expect(periodAt('2024-02-29', 'year', '2025-03-01')).toEqual({ start: '2025-02-28', end: '2026-02-27' })
    expect(periodAt('2026-03-01', 'none', '2026-03-05')).toBeNull()
  })
  test('windows clip to the perk dates and follow the card anniversary', () => {
    const p = perk({ cadence: 'year', anchor: 'card', start: '2026-05-10', end: '2027-01-31' })
    const cards = [card({ anniversary: '2025-03-01' })]
    expect(windowOf(p, cards, '2026-06-01')).toEqual({ state: 'active', start: '2026-05-10', end: '2027-01-31' })
    expect(windowOf(p, cards, '2026-04-01').state).toBe('upcoming')
    expect(windowOf(p, cards, '2027-02-01').state).toBe('ended')
    const open = perk({ cadence: 'year', anchor: 'card', start: '2020-01-01', end: '' })
    expect(windowOf(open, cards, '2026-06-01')).toEqual({ state: 'active', start: '2026-03-01', end: '2027-02-28' })
  })
})

describe('perk progress', () => {
  test('quota with a monthly allowance and a yearly cap', () => {
    const p = perk({
      name: '航班延误险', count: 2, unit: '次', cadence: 'month', anchor: 'calendar', cap: { count: 6, amount: 0, cadence: 'year' },
      logs: ['01-10', '02-10', '03-10', '04-10', '05-10', '06-03'].map((d, i) => ({ id: 'l' + i, date: '2026-' + d, count: 1, amount: 0, note: '', done: false })),
    })
    const w = wallet({ perks: [p] })
    const june = progress(p, w, '2026-06-15')
    expect(june.count).toBe(1)
    expect(june.cap).toMatchObject({ used: 6, limit: 6 })
    expect(june.left).toBe(0)
    expect(statusOf(p, june).label).toBe('本月已用完')
    expect(progress(p, w, '2026-05-15').left).toBe(1)
    expect(progress(p, w, '2027-01-02').left).toBe(2)
    expect(ruleText(p)).toBe('每月 2 次 · 每年最多 6 次')
  })
  test('amount quota reports value and reset date', () => {
    const p = perk({ name: '打车抵扣', count: 0, amount: 1000, currency: 'CNY', cadence: 'month', anchor: 'calendar',
      logs: [{ id: 'a', date: '2026-11-03', count: 0, amount: 650, note: '', done: false }] })
    const pr = progress(p, wallet({ perks: [p] }), '2026-11-20')
    expect(pr.left).toBe(350)
    expect(pr.value).toBe(650)
    expect(pr.resets).toBe('2026-12-01')
    expect(statusOf(p, pr)).toEqual({ label: '即将清零', tone: 'warn' })
  })
  test('goal counts expenses automatically with exclusions and minimums', () => {
    const p = perk({
      type: 'goal', name: '年费刷免', count: 3, unit: '笔', amount: 1000000, auto: true, minSpend: 1000,
      cadence: 'year', anchor: 'card', excluded: ['x'],
      logs: [{ id: 'm', date: '2026-04-01', count: 0, amount: 50000, note: '银行口径补记', done: false }],
    })
    const w = wallet({
      cards: [card({ anniversary: '2025-03-01', currencies: ['CNY', 'USD'] })],
      perks: [p],
      expenses: [
        expense({ id: 'a', date: '2026-03-05', original: 20000, settled: 20000 }),
        expense({ id: 'x', date: '2026-03-06', original: 90000, settled: 90000 }),
        expense({ id: 'small', date: '2026-03-07', original: 500, settled: 500 }),
        expense({ id: 'usd', date: '2026-03-08', from: 'JPY', to: 'USD', original: 10000, settled: 6666, rate: '0.6666', source: 'manual' }),
        expense({ id: 'old', date: '2026-02-27', original: 99999, settled: 99999 }),
      ],
    })
    const pr = progress(p, w, '2026-06-01')
    expect(pr.counted.map((e) => e.id)).toEqual(['a'])
    expect(pr.unpriced).toBe(1)
    expect(pr.count).toBe(1)
    expect(pr.amount).toBe(70000)
    expect(pr.reached).toBe(false)
    expect(statusOf(p, pr)).toEqual({ label: '进行中', tone: 'muted' })
    expect(needText(p, pr)).toBe('还差 2 笔 或 ¥9,300')
    const done = { ...p, minSpend: 0, logs: [...p.logs, { id: 'd', date: '2026-05-01', count: 0, amount: 0, note: '', done: true }] }
    const after = progress(done, w, '2026-06-01')
    expect(after.count).toBe(3)
    expect(after.reached).toBe(true)
    expect(statusOf(done, after).label).toBe('已兑现')
  })
  test('icons are inferred from names', () => {
    expect(suggestIcon('境内机场贵宾厅')).toBe('lounge')
    expect(suggestIcon('航空延误险')).toBe('insurance')
    expect(suggestIcon('用卡年度刷满免年费')).toBe('fee')
    expect(suggestIcon('Uber Cash')).toBe('ride')
    expect(suggestIcon('其他')).toBe('other')
  })
})

describe('wallet and templates', () => {
  test('anything but a schema 2 wallet starts empty', () => {
    expect(normalize(null)).toEqual(emptyWallet())
    expect(normalize({ schema: 1, cards: [{}] })).toEqual(emptyWallet())
    expect(normalize({ ...emptyWallet(), cards: [{ ...card(), feeLog: undefined }] }).cards[0].feeLog).toEqual([])
  })
  test('cards round-trip through templates with their perks', () => {
    const c = card({ anniversary: '2026-03-01', fee: 88000, currencies: ['CNY', 'USD'] })
    const quota = perk({ name: '贵宾厅', count: 6, cadence: 'year', anchor: 'card', logs: [{ id: 'l', date: '2026-04-01', count: 1, amount: 0, note: '', done: false }] })
    const t = templateFromCard(c, [quota])
    expect(t.perks).toHaveLength(1)
    expect(t.perks[0]).not.toHaveProperty('logs')
    const copy = cardFromTemplate(t)
    expect(copy).toMatchObject({ bank: '工商银行', fee: 88000, currencies: ['CNY', 'USD'], product: t.key })
    const perks = perksFromTemplate(t, { ...copy, anniversary: '2026-09-01' })
    expect(perks[0]).toMatchObject({ cardIds: [copy.id], start: '2026-09-01', logs: [] })
    const imported = parseTemplates(JSON.stringify([t]))
    expect(imported[0].key).not.toBe(t.key)
    expect(() => parseTemplates(JSON.stringify([{ ...t, currencies: ['XXX'] }]))).toThrow()
  })
  test('agenda surfaces due bills, expiring quotas and goals', () => {
    const c = card({ statementDay: 5, dueDay: 25, anniversary: '2025-12-20', fee: 200000 })
    const w = wallet({
      cards: [c],
      bills: [{ id: 'b', cardId: 'c1', currency: 'CNY', amount: 328800, statement: '2026-11-05', due: '2026-11-25', paid: false, paidOn: '' }],
      perks: [perk({ id: 'q', name: '贵宾厅', count: 6, cadence: 'year', anchor: 'calendar' })],
    })
    expect(agenda(w, '2026-11-28').map((i) => i.kind)).toEqual(['bill', 'fee'])
    const items = agenda(w, '2026-12-20')
    expect(items.map((i) => i.kind)).toEqual(['bill', 'statement', 'fee', 'quota'])
    expect(items[0]).toMatchObject({ tone: 'danger', detail: '已逾期 25 天' })
    expect(items[3]).toMatchObject({ title: '贵宾厅', detail: '剩 6 次 · 到期清零' })
  })
})

describe('split ledger', () => {
  const people = [{ id: 'fam', name: '家人', color: 'rose' as const }, { id: 'mom', name: '妈妈', color: 'sky' as const }]
  const base = wallet({
    split: { enabled: true, people, settlements: [{ id: 's1', personId: 'fam', date: '2026-11-20', currency: 'CNY', amount: 5000, note: '微信转账' }] },
    expenses: [
      expense({ id: 'a', date: '2026-11-10', settled: 12000, original: 12000 }),
      expense({ id: 'b', date: '2026-11-12', settled: 3000, original: 3000 }),
      expense({ id: 'c', date: '2026-11-15', from: 'JPY', to: 'USD', original: 1000, settled: 667, rate: '0.00667', source: 'manual' }),
    ],
  })
  test('assigning whole expenses and computing balances per currency', () => {
    const w = assign(assign(base, ['a', 'c'], 'fam'), ['b'], 'mom')
    const fam = balances(w).get('fam')!
    expect(fam).toEqual([
      { currency: 'CNY', owed: 12000, paid: 5000, left: 7000, count: 1 },
      { currency: 'USD', owed: 667, paid: 0, left: 667, count: 1 },
    ])
    expect(balances(w).get('mom')).toEqual([{ currency: 'CNY', owed: 3000, paid: 0, left: 3000, count: 1 }])
    expect(ledger(w, 'fam').map((r) => r.key)).toEqual(['s1', 'c:fam', 'a:fam'])
    expect(assign(w, ['a'], null).expenses.find((e) => e.id === 'a')).not.toHaveProperty('shares')
  })
  test('removing a person drops their shares and repayments only', () => {
    const w = removePerson(assign(assign(base, ['a'], 'fam'), ['b'], 'mom'), 'fam')
    expect(w.split.people.map((p) => p.id)).toEqual(['mom'])
    expect(w.split.settlements).toEqual([])
    expect(w.expenses.find((e) => e.id === 'a')).not.toHaveProperty('shares')
    expect(w.expenses.find((e) => e.id === 'b')?.shares).toEqual([{ personId: 'mom', amount: 3000 }])
  })
})

describe('statement cycles and card years', () => {
  test('a cycle runs from the day after the previous statement', () => {
    expect(cycleOf({ statementDay: 5 }, '2026-11-05')).toEqual({ start: '2026-10-06', end: '2026-11-05' })
    expect(cycleOf({ statementDay: 31 }, '2026-02-28')).toEqual({ start: '2026-02-01', end: '2026-02-28' })
    expect(cycleOf({ statementDay: 0 }, '2026-11-05')).toBeNull()
    const c = card({ statementDay: 5, currencies: ['CNY', 'USD'] })
    const spend = cycleSpend(c, [
      expense({ id: 'in', date: '2026-10-06', settled: 1000 }),
      expense({ id: 'edge', date: '2026-11-05', settled: 2000 }),
      expense({ id: 'next', date: '2026-11-06', settled: 4000 }),
      expense({ id: 'usd', date: '2026-10-20', to: 'USD', settled: 8000 }),
    ], '2026-11-05', 'CNY')
    expect(spend).toMatchObject({ count: 2, amount: 3000 })
  })
  test('value delivered this card year', () => {
    const c = card({ anniversary: '2025-12-20', currencies: ['CNY'] })
    const lounge = perk({ count: 6, value: 20000, logs: [
      { id: 'a', date: '2026-03-01', count: 1, amount: 0, note: '', done: false },
      { id: 'b', date: '2025-11-01', count: 1, amount: 0, note: '', done: false },
    ] })
    const ride = perk({ count: 0, amount: 1000, logs: [{ id: 'c', date: '2026-06-01', count: 0, amount: 650, note: '', done: false }] })
    expect(cardYear(c, '2026-06-01')).toEqual({ start: '2025-12-20', end: '2026-12-19' })
    expect(yearValue(c, [lounge, ride], '2026-06-01').value).toBe(20650)
  })
})

describe('statement prompts', () => {
  test('only cards that track bills or had spending are prompted', () => {
    const tracked = card({ id: 'tracked', statementDay: 5, dueDay: 25 })
    const spending = card({ id: 'spending', statementDay: 5, dueDay: 0, currencies: ['CNY', 'USD'] })
    const quiet = card({ id: 'quiet', statementDay: 5, dueDay: 25 })
    const w = wallet({
      cards: [tracked, spending, quiet],
      bills: [{ id: 'old', cardId: 'tracked', currency: 'CNY', amount: 100, statement: '2026-10-05', due: '2026-10-25', paid: true, paidOn: '2026-10-20' }],
      expenses: [
        expense({ id: 'a', cardId: 'spending', date: '2026-10-20', settled: 1000 }),
        expense({ id: 'b', cardId: 'spending', date: '2026-11-01', to: 'USD', from: 'USD', settled: 250, original: 250 }),
      ],
    })
    const prompts = statementPrompts(w, '2026-11-10')
    expect(prompts.map((p) => p.card.id)).toEqual(['tracked', 'spending'])
    expect(prompts[1].spend).toEqual([{ currency: 'CNY', count: 1, amount: 1000 }, { currency: 'USD', count: 1, amount: 250 }])
    expect(billsFromPrompt(prompts[1], () => 'x')).toEqual([]) // no due date, so no one-click bill
    const withDue = statementPrompts({ ...w, cards: [{ ...spending, dueDay: 25 }] }, '2026-11-10')[0]
    expect(billsFromPrompt(withDue, () => 'x').map((b) => [b.currency, b.amount, b.due])).toEqual([['CNY', 1000, '2026-11-25'], ['USD', 250, '2026-11-25']])
  })
})
