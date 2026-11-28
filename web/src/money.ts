export type Currency = string
const preferred = ['CNY', 'USD', 'HKD', 'JPY', 'EUR', 'GBP', 'TWD', 'CAD', 'AUD', 'SGD', 'KRW', 'CHF']
export const currencies = [...new Set([...preferred, ...Intl.supportedValuesOf('currency')])]
const names = new Intl.DisplayNames('zh-CN', { type: 'currency' })
export const unitName = (code: string) => names.of(code) || code
export function digits(code: string) {
  return (
    new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions()
      .maximumFractionDigits ?? 2
  )
}
export const scale = (code: string) => 10 ** digits(code)
export const symbol = (code: string) =>
  ({ CNY: '¥', USD: '$', JPY: 'JP¥', HKD: 'HK$', TWD: 'NT$', EUR: '€', GBP: '£' })[code] || code + ' '
export const number = (minor: number, code: string) =>
  (minor / scale(code)).toLocaleString('en-US', {
    minimumFractionDigits: digits(code),
    maximumFractionDigits: digits(code),
  })
export const money = (minor: number, code: string) => symbol(code) + number(minor, code)
export function convert(minor: number, from: string, to: string, rate: string) {
  if (
    !/^(0|[1-9]\d{0,9})(\.\d{1,12})?$/.test(rate) ||
    Number(rate) <= 0 ||
    !Number.isSafeInteger(minor) ||
    minor < 0
  )
    return NaN
  const [whole, dec = ''] = rate.split('.')
  const numerator = BigInt(minor) * BigInt(whole + dec) * BigInt(scale(to))
  const denominator = 10n ** BigInt(dec.length) * BigInt(scale(from))
  const result = Number((numerator * 2n + denominator) / (denominator * 2n))
  return Number.isSafeInteger(result) ? result : NaN
}
export const decimalRate = (n: number) => n.toFixed(12).replace(/\.?0+$/, '')
