import { uid } from './model.ts'
import type { Card } from './model.ts'
import type { Rule, RuleDefinition } from './rules.ts'

export type ProductTemplate = {
  key: string
  bank: string
  name: string
  alias: string
  region: string
  network: Card['network']
  units: string[]
  fee: number | null
  feeNote: string
  sources: string[][]
  checked: string
  items: (RuleDefinition & { evidence: string })[]
}
export function blankTemplate(): ProductTemplate {
  return {
    key: 'user-' + uid(),
    name: '',
    bank: '',
    alias: '',
    region: 'CN',
    network: 'Other',
    units: ['CNY'],
    fee: null,
    feeNote: '',
    sources: [],
    checked: '',
    items: [],
  }
}
export function instantiateCard(p: ProductTemplate): Card {
  return {
    id: uid(),
    product: p.key,
    name: p.name,
    bank: p.bank,
    region: p.region,
    network: p.network,
    currency: p.units[0],
    otherCurrencies: p.units.slice(1),
    last4: '',
    closeDay: 0,
    dueDay: 0,
    fee: p.fee ?? 0,
    feeUnknown: p.fee === null,
    feeDate: '',
    feeNote: p.feeNote,
    color: p.region === 'US' ? 'ocean' : p.region === 'HK' ? 'clay' : 'forest',
  }
}
export function definitionOf(r: Rule): RuleDefinition {
  const {
    name,
    category,
    cycle,
    start,
    end,
    currency,
    unit,
    count,
    amount,
    logic,
    lifetimeCount,
    lifetimeAmount,
    terms,
    source,
  } = r
  return {
    name,
    category,
    cycle,
    start,
    end,
    currency,
    unit,
    count,
    amount,
    logic,
    lifetimeCount,
    lifetimeAmount,
    terms,
    source,
  }
}
export function templateFromCard(c: Card, rules: Rule[]): ProductTemplate {
  return {
    ...blankTemplate(),
    name: c.name,
    bank: c.bank,
    region: c.region,
    network: c.network,
    units: [c.currency, ...(c.otherCurrencies || [])],
    fee: c.feeUnknown ? null : c.fee,
    feeNote: c.feeNote,
    items: rules
      .filter((r) => r.cardIds.includes(c.id))
      .map((r) => ({ ...definitionOf(r), start: '', end: '', evidence: '个人规则' })),
  }
}
