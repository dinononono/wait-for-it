import { useState, type KeyboardEvent } from 'react'
import { parsePosition, prettyTime } from './subtitles'

type Props = {
  value: number
  label: string
  className?: string
  exact?: boolean
  disabled?: boolean
  min: number
  max: number
  pause: () => void
  change: (t: number) => void
  report: (msg: string) => void
}

export function TimeValue({
  value,
  label,
  className,
  exact,
  disabled,
  min,
  max,
  pause,
  change,
  report,
}: Props) {
  const [editing, edit] = useState(false)
  const [raw, setRaw] = useState('')
  const formatted = prettyTime(value, !!exact)
  function start() {
    pause()
    setRaw(prettyTime(value, true))
    edit(true)
  }
  function key(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    event.stopPropagation()
    if (event.key === 'Escape') {
      event.preventDefault()
      edit(false)
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      const t = parsePosition(raw)
      if (t === null || t < min || t > max) {
        report('Enter a time between ' + prettyTime(min, true) + ' and ' + prettyTime(max, true) + ' s.')
        event.currentTarget.select()
        return
      }
      edit(false)
      change(t)
    }
  }
  return editing ? (
    <input
      type="text"
      className={'time-entry ' + (className ?? '')}
      aria-label={label}
      value={raw}
      autoFocus
      autoComplete="off"
      maxLength={20}
      spellCheck={false}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={key}
      onChange={(e) => setRaw(e.target.value)}
      onBlur={() => edit(false)}
    />
  ) : (
    <button
      type="button"
      className={'time-value ' + (className ?? '')}
      onClick={start}
      disabled={disabled}
      title={label + ' · Enter seconds or a timecode'}
      aria-label={label + ', ' + formatted + ' s'}
    >
      {formatted} s
    </button>
  )
}
