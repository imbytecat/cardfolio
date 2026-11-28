import { test } from 'node:test'
import assert from 'node:assert/strict'
import { convert, decimalRate, money } from '../src/money.ts'
import { billDates, nextFee } from '../src/model.ts'

test('currency minor units, rounding and invalid quotes', () => {
  assert.equal(convert(1000, 'JPY', 'KWD', '0.00215'), 2150)
  assert.equal(convert(101, 'USD', 'EUR', '0.5'), 51)
  assert.equal(convert(10500, 'USD', 'JPY', '150'), 15750)
  assert.equal(money(1234, 'KWD'), 'KWD 1.234')
  assert.equal(decimalRate(150), '150')
  assert.ok(Number.isNaN(convert(100, 'CNY', 'USD', '0')))
})
test('billing dates clamp to the last day and roll years', () => {
  assert.deepEqual(billDates({ closeDay: 31, dueDay: 31 }, '2024-01-31'), {
    close: '2024-01-31',
    due: '2024-02-29',
  })
  assert.deepEqual(billDates({ closeDay: 30, dueDay: 2 }, '2024-12-30'), {
    close: '2024-12-30',
    due: '2025-01-02',
  })
  assert.equal(nextFee('2024-02-29'), '2025-02-28')
})
