import { isCurrency } from './money'
import { today } from './dates'

export type Network = 'Visa' | 'Mastercard' | 'Amex' | 'UnionPay' | 'JCB' | 'Discover' | 'Diners' | 'Other'
export const networks: Network[] = ['Visa', 'Mastercard', 'UnionPay', 'Amex', 'JCB', 'Discover', 'Diners', 'Other']
export const networkName: Record<Network, string> = {
  Visa: 'Visa', Mastercard: 'Mastercard', UnionPay: '银联', Amex: 'American Express',
  JCB: 'JCB', Discover: 'Discover', Diners: 'Diners Club', Other: '其他',
}

export type Theme =
  | 'obsidian' | 'graphite' | 'titanium' | 'midnight' | 'ocean' | 'emerald'
  | 'burgundy' | 'copper' | 'champagne' | 'aurora' | 'sakura'
export const themes: { id: Theme; name: string }[] = [
  { id: 'obsidian', name: '曜石黑' }, { id: 'graphite', name: '石墨灰' }, { id: 'titanium', name: '钛金银' },
  { id: 'midnight', name: '午夜蓝' }, { id: 'ocean', name: '海湾蓝' }, { id: 'emerald', name: '祖母绿' },
  { id: 'burgundy', name: '勃艮第' }, { id: 'copper', name: '赤铜' }, { id: 'champagne', name: '香槟金' },
  { id: 'aurora', name: '极光紫' }, { id: 'sakura', name: '樱花粉' },
]

export type FeeOutcome = 'paid' | 'waived' | 'points'
export type FeeRecord = { date: string; outcome: FeeOutcome; amount: number }

export type Card = {
  id: string
  bank: string
  name: string
  network: Network
  region: string
  /** Settlement accounts; the first one is primary and prices the annual fee. */
  currencies: string[]
  last4: string
  theme: Theme
  /** Catalog design id, or a personal JPEG thumbnail; never both. */
  art: string
  image: string
  statementDay: number
  /** `day`: fixed day of month; `after`: N days after the statement date. */
  dueMode: 'day' | 'after'
  dueDay: number
  /** Annual fee in minor units of the primary currency; `null` when unknown. */
  fee: number | null
  /** Card-year start / annual fee date. Only month and day recur. */
  anniversary: string
  feeNote: string
  /** Outcome per annual fee occurrence, keyed by the occurrence date. */
  feeLog: FeeRecord[]
  product: string
  note: string
}

export type Bill = {
  id: string
  cardId: string
  currency: string
  amount: number
  statement: string
  due: string
  paid: boolean
  paidOn: string
}

export type Expense = {
  id: string
  cardId: string
  name: string
  date: string
  from: string
  to: string
  original: number
  settled: number
  rate: string
  rateDate: string
  source: 'same' | 'manual' | 'market'
  /** Set on expenses pushed through the API: the caller's id (repeats are ignored) or `api-<id>`. */
  ref?: string
  /** Parts of the billed amount (in `to`) owed by people in the split ledger. */
  shares?: Share[]
}

export type PersonColor = 'rose' | 'amber' | 'emerald' | 'sky' | 'violet' | 'slate'
export const personColors: PersonColor[] = ['rose', 'amber', 'emerald', 'sky', 'violet', 'slate']
export type Person = { id: string; name: string; color: PersonColor }
export type Share = { personId: string; amount: number }
/** Money a person paid back. */
export type Settlement = { id: string; personId: string; date: string; currency: string; amount: number; note: string }
/** Optional cost-sharing ledger, e.g. for a supplementary card held by someone else. */
export type Split = { enabled: boolean; people: Person[]; settlements: Settlement[] }

/**
 * quota — an allowance you use up (6 lounge visits a year, $10 ride credit a month)
 * goal  — a target you reach by spending (fee waiver, welcome offer)
 * info  — coverage or service with nothing to count (roadside assistance)
 */
export type PerkType = 'quota' | 'goal' | 'info'
export type Cadence = 'none' | 'month' | 'quarter' | 'half' | 'year'
export type Anchor = 'calendar' | 'card'
export type PerkIcon =
  | 'lounge' | 'flight' | 'hotel' | 'dining' | 'ride' | 'travel' | 'insurance'
  | 'health' | 'gift' | 'cashback' | 'points' | 'fee' | 'shopping' | 'other'

export type PerkSpec = {
  type: PerkType
  name: string
  icon: PerkIcon
  /** quota: allowance; goal: target. 0 means the measure is unused. */
  count: number
  unit: string
  amount: number
  currency: string
  /** goal with both targets: reach either (`any`) or both (`all`). */
  logic: 'any' | 'all'
  cadence: Cadence
  anchor: Anchor
  /** Outer limit for quotas, e.g. 2 a month but at most 6 a year. Zeros mean none. */
  cap: { count: number; amount: number; cadence: Cadence }
  /** goal: derive progress from expenses on the linked cards. */
  auto: boolean
  /** goal: completing it waives the card's annual fee. */
  waivesFee: boolean
  /** goal + auto: only transactions of at least this amount count. */
  minSpend: number
  /** quota by count: rough value of one use, for the fee-vs-value view. */
  value: number
  notes: string
  source: string
  start: string
  end: string
}
export type PerkLog = { id: string; date: string; count: number; amount: number; note: string; done: boolean }
export type Perk = PerkSpec & { id: string; cardIds: string[]; excluded: string[]; logs: PerkLog[] }

export type Template = {
  key: string
  bank: string
  name: string
  alias: string
  region: string
  network: Network
  currencies: string[]
  fee: number | null
  feeNote: string
  checked: string
  sources: { label: string; url: string }[]
  perks: PerkSpec[]
}

export type Wallet = {
  schema: 2
  homeCurrency: string
  cards: Card[]
  bills: Bill[]
  expenses: Expense[]
  perks: Perk[]
  templates: Template[]
  split: Split
}

export const emptyWallet = (): Wallet => ({
  schema: 2, homeCurrency: 'CNY', cards: [], bills: [], expenses: [], perks: [], templates: [],
  split: { enabled: false, people: [], settlements: [] },
})

/** Anything that is not a schema-2 wallet is treated as a fresh, empty one. */
export function normalize(raw: unknown): Wallet {
  const w = raw as Partial<Wallet> | null
  if (!w || w.schema !== 2) return emptyWallet()
  return {
    ...emptyWallet(),
    ...w,
    homeCurrency: w.homeCurrency && isCurrency(w.homeCurrency) ? w.homeCurrency : 'CNY',
    cards: (w.cards ?? []).map((c) => ({ ...c, feeLog: c.feeLog ?? [] })),
    perks: (w.perks ?? []).map((p) => ({ ...p, excluded: p.excluded ?? [], logs: p.logs ?? [] })),
    split: { enabled: !!w.split?.enabled, people: w.split?.people ?? [], settlements: w.split?.settlements ?? [] },
  }
}

export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')

export function blankCard(region = 'CN', currency = 'CNY'): Card {
  return {
    id: uid(), bank: '', name: '', network: 'UnionPay', region, currencies: [currency], last4: '',
    theme: 'obsidian', art: '', image: '', statementDay: 0, dueMode: 'day', dueDay: 0, fee: null,
    anniversary: '', feeNote: '', feeLog: [], product: '', note: '',
  }
}

export function blankSpec(type: PerkType, currency: string): PerkSpec {
  return {
    type, name: '', icon: 'other', count: type === 'quota' ? 1 : 0, unit: type === 'goal' ? '笔' : '次',
    amount: 0, currency, logic: 'any', cadence: 'year', anchor: type === 'goal' ? 'card' : 'calendar',
    cap: { count: 0, amount: 0, cadence: 'none' }, auto: type === 'goal', waivesFee: false, minSpend: 0, value: 0,
    notes: '', source: '', start: '', end: '',
  }
}

export function perkFromSpec(spec: PerkSpec, cardIds: string[], start = today()): Perk {
  return { ...spec, id: uid(), cardIds, start: spec.start || start, excluded: [], logs: [] }
}


export const outcomeName: Record<FeeOutcome, string> = { waived: '已减免', paid: '已缴纳', points: '积分抵扣' }

/** Replaces an item with the same id, or appends it. */
export function upsert<T extends { id: string }>(rows: T[], item: T) {
  return rows.some((r) => r.id === item.id) ? rows.map((r) => (r.id === item.id ? item : r)) : [...rows, item]
}

/** Removes a card with its bills, expenses and any perk it no longer shares with another card. */
export function removeCard(w: Wallet, id: string): Wallet {
  const cards = w.cards.filter((c) => c.id !== id)
  return {
    ...w,
    cards,
    bills: w.bills.filter((b) => b.cardId !== id),
    expenses: w.expenses.filter((e) => e.cardId !== id),
    perks: w.perks.flatMap((p) => {
      if (!p.cardIds.includes(id)) return [p]
      const rest = p.cardIds.filter((x) => x !== id)
      const ok = rest.length && cards.some((c) => rest.includes(c.id) && c.currencies.includes(p.currency))
      return ok ? [{ ...p, cardIds: rest }] : []
    }),
  }
}
