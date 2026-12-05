import { useId } from 'react'

const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })
export const formatNumber = (value: number) => number.format(value)

type RangeControlProps = {
  label: string
  value: number
  min: number
  max: number
  step: number
  unit?: string
  onChange: (value: number) => void
}

export function RangeControl({ label, value, min, max, step, unit = '', onChange }: RangeControlProps) {
  const id = useId()

  return (
    <div className="range-control">
      <div className="range-heading">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id}>{formatNumber(value)}{unit}</output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={formatNumber(value) + unit}
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
      />
      <div className="range-limits" aria-hidden="true">
        <span>{formatNumber(min)}{unit}</span>
        <span>{formatNumber(max)}{unit}</span>
      </div>
    </div>
  )
}
