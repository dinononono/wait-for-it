import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { type Editor, rangeText, previewPlan } from './editor'
import type { Project } from './media'
import { choices, samples } from './samples'
import { plainText, reading, prettyTime } from './subtitles'
import { FileInputs, useProjectFiles } from './ImportFiles'
import { Icon } from './icons'

export function Dialog({
  title,
  children,
  close,
  kind,
  receiveFiles,
}: {
  title: string
  children: ReactNode
  close: () => void
  kind: string
  receiveFiles?: (files: File[]) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      className={'dialog ' + kind}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        e.stopPropagation()
        e.dataTransfer.dropEffect = receiveFiles ? 'copy' : 'none'
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return
        e.preventDefault()
        e.stopPropagation()
        receiveFiles?.([...e.dataTransfer.files])
      }}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-inner">
        <header>
          <h2 id="dialog-title">{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <Icon name="close" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function OpenDialog({
  editor,
  files,
  close,
  loaded,
}: {
  editor?: Editor
  files: File[]
  close: () => void
  loaded: (p: Project) => void
}) {
  const state = useProjectFiles(loaded, editor, files)
  const { confirm, existing, setExisting, file, error, busy, receive } = state
  if (confirm)
    return (
      <Dialog title="Replace this edit?" kind="confirm-files" close={state.back}>
        <p>Opening another project will discard unexported changes. Your source files will stay intact.</p>
        <div className="confirm-actions">
          <button onClick={close}>Keep editing</button>
          <button className="primary" onClick={confirm}>
            Discard and open
          </button>
        </div>
      </Dialog>
    )
  return (
    <Dialog title="Open files" kind="open-dialog" close={close} receiveFiles={busy ? undefined : receive}>
      <p className="dialog-copy">
        Drop your video and its UTF-8 SRT here or choose them below. The SRT can be up to 16 MiB. Both files
        stay on this device.
      </p>
      <FileInputs state={state}>
        {editor && !file && (
          <label className="reuse">
            <input
              type="checkbox"
              checked={existing}
              disabled={!!busy}
              onChange={(e) => setExisting(e.target.checked)}
            />
            <span>Use current video · {editor.project.name}</span>
          </label>
        )}
      </FileInputs>
      <p className="unchanged">Your video stays unchanged.</p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button disabled={!state.ready || !!busy} className="primary load" onClick={state.open}>
        {busy ? 'Opening…' : 'Open in editor'}
      </button>
      <div className="sample-options">
        <span>Try a sample</span>
        {choices.map((n) => (
          <button key={n} disabled={!!busy} onClick={() => state.sample(n)}>
            {samples[n].label}
            <Icon name="right" size={16} />
          </button>
        ))}
      </div>
    </Dialog>
  )
}

export function ListDialog({ editor, close }: { editor: Editor; close: () => void }) {
  const { index, cues } = editor.current()
  const [q, setQ] = useState('')
  const [limit, setLimit] = useState(80)
  const term = q.trim().toLocaleLowerCase()
  const captions = useMemo(
    () =>
      cues.map((c, i) => {
        const text = plainText(c.text)
        return { c, i, text, search: text.toLocaleLowerCase() }
      }),
    [cues],
  )
  const rows = term ? captions.filter(({ search }) => search.includes(term)) : captions
  const search = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (window.matchMedia('(pointer:fine)').matches) search.current?.focus({ preventScroll: true })
  }, [])
  const active = useRef<HTMLButtonElement>(null)
  const [offset, setOffset] = useState(Math.max(0, index - 35))
  useEffect(() => {
    if (!term) active.current?.scrollIntoView({ block: 'center' })
  }, [term])
  return (
    <Dialog title="Captions" kind="list-dialog" close={close}>
      <label className="search">
        <Icon name="search" size={18} />
        <input
          ref={search}
          type="search"
          autoComplete="off"
          spellCheck={false}
          placeholder="Find a caption…"
          aria-label="Find a caption"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setLimit(80)
            setOffset(e.target.value.trim() ? 0 : Math.max(0, index - 35))
          }}
        />
        <span>{rows.length}</span>
      </label>
      <div className="cue-results">
        {offset > 0 && (
          <button
            className="load-rows"
            onClick={() => {
              setLimit((n) => n + 80)
              setOffset((o) => Math.max(0, o - 80))
            }}
          >
            Earlier captions
          </button>
        )}
        {rows.slice(offset, offset + limit).map(({ c, i, text }) => (
          <button
            key={c.id}
            className="cue-row"
            ref={i === index ? active : undefined}
            aria-current={i === index}
            onClick={() => {
              editor.browse(i)
              close()
            }}
          >
            <span className="row-index">{i + 1}</span>
            <span className="row-text" dir="auto">
              {text}
            </span>
            <span className="timecode">{rangeText(c)}</span>
          </button>
        ))}
        {!rows.length && <p>No captions match “{q}”.</p>}
        {rows.length > offset + limit && (
          <button className="load-rows" onClick={() => setLimit((n) => n + 80)}>
            Later captions
          </button>
        )}
      </div>
    </Dialog>
  )
}

export function HelpDialog({ close }: { close: () => void }) {
  const mod = /Mac|iPhone|iPad/i.test(navigator.platform) ? '⌘' : 'Ctrl'
  const shortcuts = [
    ['Play or pause', 'Space'],
    ['Hold for a selected word, release on its sound', 'Space'],
    ['Replay a proposed cut', 'Space'],
    ['Move by one frame, or 10 ms if unknown', '← →'],
    ['Edit the wording during review', 'E'],
    ['Apply the preview', 'Enter'],
    ['Reopen the displayed edit', 'R'],
    ['Cancel or go back', 'Esc'],
    ['Undo / redo', mod + ' Z  /  ' + mod + ' ⇧ Z'],
    ['Open files', mod + ' O'],
    ['Export SRT', mod + ' S'],
  ]
  return (
    <Dialog title="Keyboard shortcuts" kind="help-dialog" close={close}>
      <dl>
        {shortcuts.map(([action, key]) => (
          <div key={action}>
            <dt>{action}</dt>
            <dd>
              <kbd>{key}</kbd>
            </dd>
          </div>
        ))}
      </dl>
      <p className="dialog-copy">
        Pick a word and choose Start without holding, then Mark now. For a visual reveal, pause on the right
        frame and choose Use this frame. Click any editable time to enter seconds or a timecode.
      </p>
      <p className="dialog-copy">
        Audio suggestions look for a sound after a pause. They can’t identify words. Review before applying.
        Reading warnings use 20 characters per second or 0.70 s as rough guides.
      </p>
      <p className="dialog-copy">
        To try a sample in your own player, click the video and SRT filenames below the editor to download
        the originals.
      </p>
    </Dialog>
  )
}

export function WordingDialog({ editor, close }: { editor: Editor; close: () => void }) {
  const { selection, draft } = editor.current()
  const original = selection!
  const plan = previewPlan(editor.cue, original, draft!)
  const [fields, setFields] = useState({ setup: plan.first?.text ?? '', reveal: plan.second.text })
  const [error, setError] = useState('')
  const modified = fields.setup !== original.setup || fields.reveal !== original.reveal
  function field(key: 'setup' | 'reveal', ms: number) {
    const value = fields[key]
    const speed = reading(value, ms)
    const name = key === 'setup' ? 'Setup' : 'Reveal'
    return (
      <label className="wording-field">
        <span>{name}</span>
        <span className={speed.fast ? 'speed fast' : 'speed'}>
          {prettyTime(ms)} s · {speed.cps.toFixed(1)} characters/s
        </span>
        <textarea
          aria-label={name}
          rows={2}
          value={value}
          dir="auto"
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => {
            setFields({ ...fields, [key]: e.target.value })
            setError('')
          }}
        />
      </label>
    )
  }
  return (
    <Dialog title="Edit wording" kind="wording-dialog" close={close}>
      <p className="dialog-copy">
        Check the reading speed as you type. Changes stay in preview until you apply the edit.
      </p>
      {plan.setup && field('setup', plan.setup.ms)}
      {field('reveal', plan.reveal.ms)}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="confirm-actions">
        <button
          disabled={!modified}
          onClick={() => {
            setFields({ setup: original.setup, reveal: original.reveal })
            setError('')
          }}
        >
          Reset wording
        </button>
        <button
          className="primary"
          onClick={() => {
            try {
              editor.revise(fields)
              close()
            } catch (err) {
              setError((err as Error).message)
            }
          }}
        >
          Update preview
        </button>
      </div>
    </Dialog>
  )
}
