import countryToCurrency from 'country-to-currency'
import { isCurrency } from './money'

/** Regions most people here hold cards in; everything else lives behind search. */
export const commonRegions = ['CN', 'HK', 'MO', 'TW', 'US', 'JP', 'SG', 'GB']

const names = new Intl.DisplayNames('zh-CN', { type: 'region', fallback: 'none' })
const local: Record<string, string> = { CN: '中国大陆', HK: '中国香港', MO: '中国澳门', TW: '中国台湾' }
export const regionName = (code: string) => local[code] ?? names.of(code) ?? code

const notCountries = new Set(['ZZ', 'XA', 'XB', 'EU', 'EZ', 'UN', 'QO', 'AA', 'XK'])
const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
export const allRegions = Array.from(letters)
  .flatMap((a) => Array.from(letters, (b) => a + b))
  .filter((code) => !notCountries.has(code) && names.of(code) && names.of(code) !== code)
  .sort((a, b) => regionName(a).localeCompare(regionName(b), 'zh-CN'))

/** The local currency of a region, when it is one the app knows. */
export function currencyForRegion(code: string): string | undefined {
  const currency = (countryToCurrency as Record<string, string | undefined>)[code]
  return currency && isCurrency(currency) ? currency : undefined
}
