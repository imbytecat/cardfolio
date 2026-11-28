const names = new Intl.DisplayNames('zh-CN', { type: 'region', fallback: 'none' })
export const regionName = (code: string) =>
  code === 'CN' ? '中国大陆' : code === 'HK' ? '中国香港' : names.of(code) || code
const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
export const regions = [
  'CN',
  'HK',
  'US',
  ...Array.from(letters)
    .flatMap((a) => Array.from(letters, (b) => a + b))
    .filter((c) => !['CN', 'HK', 'US', 'ZZ', 'XA', 'XB'].includes(c) && names.of(c)),
]
