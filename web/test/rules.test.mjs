import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rulePeriod, ruleProgress } from '../src/rules.ts'
import { billDates } from '../src/model.ts'

const base = {
  cycle: 'month',
  start: '2026-01-31',
  end: '2026-03-29',
  unit: '笔',
  currency: 'CNY',
  logic: 'any',
  count: 15,
  amount: 1000000,
  lifetimeCount: 18,
  logs: [],
}
const log = (date, count, amount) => ({ date, count, amount, confirmed: false })
test('month-end anchor, effective dates, OR and retained history', () => {
  const r = {
    ...base,
    logs: [log('2026-02-27', 15, 0), log('2026-02-28', 1, 1000000), log('2026-03-27', 2, 0)],
  }
  assert.deepEqual(rulePeriod(r, '2026-02-28'), { start: '2026-02-28', end: '2026-03-29' })
  assert.equal(ruleProgress(r, '2026-02-27').status, '已达标 · 待确认')
  assert.equal(ruleProgress(r, '2026-02-28').count, 1)
  assert.equal(ruleProgress(r, '2026-02-28').status, '已达标 · 待确认')
  assert.equal(ruleProgress({ ...r, logic: 'all' }, '2026-02-28').status, '跟踪中')
  assert.equal(ruleProgress(r, '2026-03-27').status, '已达累计上限')
  assert.equal(ruleProgress(r, '2026-03-30').status, '已结束')
  assert.equal(ruleProgress(r, '2026-01-30').status, '尚未开始')
})
test('confirmation only applies in the same cycle; leap-day year retains anchor', () => {
  const r = {
    ...base,
    cycle: 'year',
    start: '2024-02-29',
    end: '',
    logs: [{ ...log('2025-01-10', 0, 0), confirmed: true }],
  }
  assert.equal(ruleProgress(r, '2025-02-27').status, '本期已确认')
  assert.equal(rulePeriod(r, '2025-02-28').start, '2025-02-28')
  assert.equal(ruleProgress(r, '2025-02-28').status, '跟踪中')
  assert.equal(rulePeriod(r, '2028-02-29').start, '2028-02-29')
})
test('cards with incomplete billing schedules need actual statement dates', () => {
  assert.deepEqual(billDates({ closeDay: 0, dueDay: 0 }), { close: '', due: '' })
  assert.deepEqual(billDates({ closeDay: 0, dueDay: 0 }, '2026-11-10'), { close: '2026-11-10', due: '' })
})

test('reusable templates contain product terms and exclude private instance data', async () => {
  const { templateFromCard, instantiateCard } = await import('../src/templates.ts')
  const card = {
    id: 'actual',
    name: '旅人卡',
    bank: '示例银行',
    currency: 'JPY',
    otherCurrencies: ['USD'],
    region: 'JP',
    network: 'Visa',
    fee: 1200,
    feeNote: '刷免',
    last4: '3829',
    feeDate: '2027-01-01',
    closeDay: 15,
    dueDay: 1,
  }
  const privateLog = {
    id: 'tx',
    date: '2026-11-20',
    count: 1,
    amount: 1000,
    note: '私人的记录',
    confirmed: false,
    expenseId: 'purchase',
  }
  const rule = {
    ...base,
    id: 'actual-rule',
    name: '消费满额',
    currency: 'JPY',
    category: '年费减免',
    terms: '达标免年费',
    source: '',
    cardIds: ['actual'],
    logs: [privateLog],
  }
  const p = templateFromCard(card, [rule])
  assert.equal(p.items.length, 1)
  assert.equal(p.items[0].start, '')
  assert.equal(p.items[0].end, '')
  assert.equal(p.items[0].amount, rule.amount)
  for (const value of ['3829', 'actual-rule', '私人的记录', 'purchase', '2027-01-01'])
    assert.ok(!JSON.stringify(p).includes(value))
  const a = instantiateCard(p),
    b = instantiateCard(p)
  assert.notEqual(a.id, b.id)
  assert.equal(a.product, p.key)
  assert.equal(a.last4, '')
  assert.equal(a.fee, 1200)
  p.name = '新版旅人卡'
  assert.equal(a.name, '旅人卡')
})
