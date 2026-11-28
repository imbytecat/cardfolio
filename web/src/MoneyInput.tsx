import { currencies, unitName } from './money'
export function UnitSelect({ value, onChange }: { value: string; onChange: (unit: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {currencies.map((c) => (
        <option key={c} value={c}>
          {c} · {unitName(c)}
        </option>
      ))}
    </select>
  )
}
