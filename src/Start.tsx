import { useEffect, useRef, useState } from 'react'
import { HelpDialog } from './Dialogs'
import { DropPage, FileInputs, pairTypes, useProjectFiles } from './ImportFiles'
import { Icon, SpaceGlyph } from './icons'
import { samples, choices } from './samples'
import type { Project } from './media'

export function Wordmark({ home }: { home?: () => void }) {
  return (
    <h1 className="wordmark">
      {home ? (
        <button type="button" onClick={home} title="Back to start" aria-label="Wait for It. Back to start">
          Wait for It.
        </button>
      ) : (
        'Wait for It.'
      )}
    </h1>
  )
}

export function Shortcuts({ open }: { open: () => void }) {
  return (
    <button className="help" aria-label="Keyboard shortcuts" onClick={open}>
      <Icon name="keys" size={19} />
      <span>Shortcuts</span>
    </button>
  )
}

export function Start({ loaded }: { loaded: (p: Project) => void }) {
  const [help, setHelp] = useState(false)
  const state = useProjectFiles(loaded)
  const { file, sub, busy, receive, ready, error, clear } = state
  const hasFiles = !!(file || sub)
  const picker = useRef<HTMLInputElement>(null)
  const area = useRef<HTMLElement>(null)
  const openingSample = busy && busy !== 'local' ? busy : null
  const focusNext = useRef(false)
  function add(files: File[]) {
    focusNext.current = true
    receive(files)
  }
  function reset() {
    focusNext.current = true
    clear()
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (help || e.defaultPrevented || e.altKey || e.isComposing) return
      if (e.key === 'Escape') {
        if (openingSample) state.cancel()
        else if (busy || hasFiles || error) reset()
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        if (!busy && !e.repeat) picker.current?.click()
      } else if (!busy && e.key === '?') {
        e.preventDefault()
        setHelp(true)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  useEffect(() => {
    if (!focusNext.current) return
    focusNext.current = false
    const target = !hasFiles
      ? 'button.open-files'
      : ready
        ? 'button.load'
        : file
          ? '[aria-label="Choose subtitles"]'
          : '[aria-label="Choose video"]'
    area.current?.querySelector<HTMLElement>(target)?.focus({ preventScroll: true })
  })
  return (
    <DropPage receive={busy || help ? undefined : add}>
      <div className="start-shell">
        <header className="start-header">
          <Wordmark />
          <span>Subtitle timing editor</span>
          <Shortcuts open={() => setHelp(true)} />
        </header>
        <main className="start-desk">
          <div className="start-copy">
            <h2>
              Keep the setup.
              <br />
              <em>Time the reveal.</em>
            </h2>
            <p>
              Pick a word. Hold{' '}
              <kbd>
                Space <SpaceGlyph />
              </kbd>{' '}
              until you hear it.
            </p>
          </div>
          <section
            ref={area}
            className={'start-files' + (hasFiles ? ' pairing' : '')}
            aria-label="Open a local project"
          >
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              accept={pairTypes}
              aria-label="Choose a video and SRT"
              disabled={!!busy}
              onChange={(e) => {
                if (e.target.files?.length) add([...e.target.files])
                e.target.value = ''
              }}
            />
            {hasFiles ? (
              <>
                <div className="pair-heading">
                  <h3>
                    {error
                      ? 'Check your files'
                      : ready
                        ? 'Ready to edit'
                        : file
                          ? 'Add your SRT'
                          : 'Add your video'}
                  </h3>
                  <button onClick={reset} aria-label="Clear files" title="Clear files">
                    <Icon name="close" size={21} />
                  </button>
                </div>
                <FileInputs state={{ ...state, receive: add }} />
                <button className="primary load" disabled={!ready || !!busy} onClick={state.open}>
                  {busy === 'local' ? 'Opening…' : 'Open in editor'}
                  <Icon name="right" size={21} />
                </button>
              </>
            ) : (
              <div className="drop-target">
                <div className="drop-glyphs" aria-hidden="true">
                  <Icon name="film" size={48} />
                  <span>+</span>
                  <Icon name="srt" size={48} />
                </div>
                <h3>Drop a video and its SRT here</h3>
                <p id="file-guidance">Together or separately · SRT up to 16&nbsp;MiB</p>
                <button
                  className="primary open-files"
                  aria-describedby="file-guidance"
                  onClick={() => picker.current?.click()}
                  disabled={!!busy}
                >
                  <Icon name="folder" size={22} /> Open files
                </button>
              </div>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
          </section>
        </main>
        <footer className="start-foot">
          <div className="start-samples" role="group" aria-label="Try a sample">
            <span>Try a sample</span>
            {choices.map((key) => (
              <button
                key={key}
                disabled={!!busy}
                aria-description={
                  key === 'Race' ? 'Five-second practice clip' : 'Twelve-second InSight clip'
                }
                onClick={() => state.sample(key)}
              >
                {samples[key].label} <span>{key === 'Race' ? '5 s' : '12 s'}</span>{' '}
                <Icon name="right" size={19} />
              </button>
            ))}
          </div>
          <span className="privacy">
            <Icon name="lock" size={18} /> Files stay on this device
          </span>
        </footer>
      </div>
      {openingSample && (
        <div className="switch-wait" role="status">
          Opening {samples[openingSample].label}… <button onClick={state.cancel}>Cancel</button>
        </div>
      )}
      {help && <HelpDialog close={() => setHelp(false)} />}
    </DropPage>
  )
}
