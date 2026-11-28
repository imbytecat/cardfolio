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

const euro = 'AT BE BG HR CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES MC SM VA AD ME'.split(' ')
const regionCurrency: Record<string, string> = {
  ...Object.fromEntries(euro.map((c) => [c, 'EUR'])),
  CN: 'CNY', HK: 'HKD', MO: 'MOP', TW: 'TWD', US: 'USD', JP: 'JPY', SG: 'SGD', GB: 'GBP',
  KR: 'KRW', CA: 'CAD', AU: 'AUD', NZ: 'NZD', CH: 'CHF', LI: 'CHF', TH: 'THB', MY: 'MYR',
  AE: 'AED', IN: 'INR', ID: 'IDR', PH: 'PHP', VN: 'VND', SA: 'SAR', QA: 'QAR', IL: 'ILS',
  TR: 'TRY', RU: 'RUB', BR: 'BRL', MX: 'MXN', ZA: 'ZAR', SE: 'SEK', NO: 'NOK', DK: 'DKK',
  IS: 'ISK', PL: 'PLN', CZ: 'CZK', HU: 'HUF', RO: 'RON', KH: 'KHR', LA: 'LAK', MN: 'MNT',
  KZ: 'KZT', PK: 'PKR', BD: 'BDT', LK: 'LKR', NP: 'NPR', EG: 'EGP', MA: 'MAD', KE: 'KES',
  NG: 'NGN', AR: 'ARS', CL: 'CLP', CO: 'COP', PE: 'PEN', UY: 'UYU', BH: 'BHD', KW: 'KWD',
  OM: 'OMR', JO: 'JOD', PA: 'USD', EC: 'USD', SV: 'USD', PR: 'USD',
}
/** The local settlement currency for a region, when it is unambiguous. */
export const currencyForRegion = (code: string): string | undefined => regionCurrency[code]
