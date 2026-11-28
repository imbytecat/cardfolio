import { useEffect, useState } from 'react'
type Quote = { base: string; quote: string; date: string; rate: number }
export function useRates(base: string, date: string, enabled = true) {
  const key = base + '/' + date
  const [result, setResult] = useState<{ key: string; rates: Record<string, Quote> }>()
  useEffect(() => {
    if (!enabled || !date) return
    const abort = new AbortController()
    async function load() {
      try {
        const res = await fetch('/api/fx?' + new URLSearchParams({ base, date }), {
          signal: abort.signal,
        })
        if (!res.ok) throw new Error()
        const rates = await res.json()
        if (!abort.signal.aborted) setResult({ key, rates })
      } catch {
        if (!abort.signal.aborted) setResult({ key, rates: {} })
      }
    }
    void load()
    return () => abort.abort()
  }, [base, date, enabled, key])
  return result?.key === key ? result : undefined
}
