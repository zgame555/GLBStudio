import { ReactNode, useState } from 'react'
import {
  Box,
  ChevronDown,
  Component,
  Footprints,
  Hand,
  Layers2,
  PersonStanding,
  Shield,
  Shirt,
  Sword,
  Gem,
} from 'lucide-react'
import type { Part } from '../../model'

export const num = (n: number) => n.toLocaleString('en')
export const size = (n: number) =>
  n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : (n / 1024).toFixed(1) + ' KB'

export function ItemIcon({ p }: { p: Part }) {
  const n = p.name.toLowerCase()
  if (n.includes('helm'))
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
        <path d="M12 2C7 3 4 5 4 11v7l6 4v-8l-4-3 6 1 6-1-4 3v8l6-4v-7c0-6-3-8-8-9zM12 2v5" />
      </svg>
    )
  const I = n.includes('shield')
    ? Shield
    : n.includes('gaunt')
      ? Hand
      : n.includes('greave')
        ? Footprints
        : n.includes('belt')
          ? Gem
          : n.includes('pauld')
            ? Component
            : p.cat === 'Weapon'
              ? Sword
              : p.cat === 'Armor'
                ? Shirt
                : p.cat === 'Body'
                  ? PersonStanding
                  : p.cat === 'Accessory'
                    ? Layers2
                    : Box
  return <I />
}

export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 34 36" aria-hidden>
      <path fill="#c6b4ff" d="M17 0 32.5 8.5 17 17 1.5 8.5Z" />
      <path fill="#9571ff" d="M1.5 12 15.5 19.8 15.5 35 1.5 27.2Z" />
      <path fill="#7153df" d="M18.5 19.8 32.5 12 32.5 27.2 18.5 35Z" />
      <path fill="#aa91ff" d="M18.5 19.8 32.5 12 32.5 18 18.5 25.7Z" />
    </svg>
  )
}

export function Btn({
  title,
  act,
  children,
  active,
  disable,
  cls = '',
}: {
  title: string
  act: () => void
  children: ReactNode
  active?: boolean
  disable?: boolean
  cls?: string
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disable}
      onClick={act}
      className={'icon ' + cls + (active ? ' active' : '')}
    >
      {children}
    </button>
  )
}

export function Select({
  value,
  change,
  list,
  disabled = false,
}: {
  value: string
  change: (v: string) => void
  list: string[][]
  disabled?: boolean
}) {
  return (
    <div className="sel">
      <select value={value} disabled={disabled} onChange={(e) => change(e.target.value)}>
        {list.map(([v, label], i) => (
          <option key={v + i} value={v}>
            {label}
          </option>
        ))}
      </select>
      <ChevronDown size={15} />
    </div>
  )
}

export function Toggle({
  on,
  action,
  children,
  disabled = false,
}: {
  on: boolean
  action: () => void
  children: ReactNode
  disabled?: boolean
}) {
  return (
    <button role="switch" aria-checked={on} className="switch" disabled={disabled} onClick={action}>
      {children}
      <span className={on ? 'on' : ''} />
    </button>
  )
}

export function Slider({
  v,
  min = 0,
  max = 100,
  step = 1,
  change,
  title,
}: {
  v: number
  min?: number
  max?: number
  step?: number
  change: (v: number) => void
  title: string
}) {
  return (
    <input
      aria-label={title}
      type="range"
      min={min}
      max={max}
      step={step}
      value={v}
      style={{
        background: 'linear-gradient(90deg,#a28aff ' + ((v - min) / (max - min)) * 100 + '%,#3e404d 0)',
      }}
      onChange={(e) => change(Number(e.target.value))}
    />
  )
}

export function AccordionSection({
  title,
  icon,
  badge,
  defaultOpen = false,
  children,
}: {
  title: string
  icon?: ReactNode
  badge?: string | number
  defaultOpen?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className={'accBox ' + (open ? 'open' : '')}>
      <button type="button" className="accHead" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {icon}
        <span className="accTitle">{title}</span>
        {badge !== undefined && badge !== '' && <small className="accBadge">{badge}</small>}
        <div className="flex" />
        <ChevronDown className={'accChevron ' + (open ? 'flip' : '')} />
      </button>
      {open && <div className="accBody">{children}</div>}
    </div>
  )
}
