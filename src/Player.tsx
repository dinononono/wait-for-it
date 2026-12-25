import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { type Editor, type Session } from './editor'
import { plainText, prettyTime } from './subtitles'
import { Icon } from './icons'
import { TimeValue } from './TimeValue'

export function Player({ editor, state: s }: { editor: Editor; state: Session }) {
  const p = editor.project
  const time = useSyncExternalStore(editor.subscribeTime, editor.now)
  const container = useRef<HTMLDivElement>(null)
  const [full, setFull] = useState(false)
  const [simulated, setSimulated] = useState(false)
  const [show, setShow] = useState(true)
  const hide = useRef(0)
  const captions = editor.captions(time).map(plainText)
  const longest = Math.max(...captions.map((text) => text.length), 0)
  const lines = captions.reduce((a, c) => a + c.split('\n').length, 0)
  const lock = s.phase === 'holding'
  function wake() {
    setShow(true)
    clearTimeout(hide.current)
    hide.current = window.setTimeout(() => setShow(false), 1800)
  }
  useEffect(() => {
    function sync() {
      setFull(document.fullscreenElement === container.current)
    }
    document.addEventListener('fullscreenchange', sync)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      clearTimeout(hide.current)
    }
  }, [])
  useEffect(() => {
    if (!simulated) return
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setSimulated(false)
      }
    }
    window.addEventListener('keydown', escape, true)
    return () => window.removeEventListener('keydown', escape, true)
  }, [simulated])
  const expanded = full || simulated
  async function fullscreen() {
    if (full) await document.exitFullscreen()
    else if (simulated) setSimulated(false)
    else {
      try {
        await container.current!.requestFullscreen()
      } catch {
        setSimulated(true)
      }
      wake()
    }
  }
  const before = s.compare
  const mark = s.draft?.cut ?? s.change?.plan.second.start
  const toggleLabel = s.playing ? 'Pause' : 'Play'
  return (
    <section aria-label="Audience preview" className="viewer">
      <div
        ref={container}
        className={
          'player' +
          (expanded ? ' expanded' : '') +
          (simulated ? ' simulated' : '') +
          (expanded && !show && s.playing ? ' controls-hidden' : '')
        }
        onPointerMove={expanded ? wake : undefined}
      >
        <div className="screen" onDoubleClick={lock ? undefined : fullscreen}>
          <video
            playsInline
            disablePictureInPicture
            preload="auto"
            ref={editor.attach}
            src={p.url}
            aria-label={p.name}
          />
          <button
            type="button"
            className="hit-screen"
            disabled={lock}
            onClick={editor.toggle}
            aria-label={toggleLabel + ' preview'}
            tabIndex={-1}
          />
          <div
            className={
              'subtitle' +
              (p.sample === 'Race' && lines === 1 && longest <= 25 ? ' cinematic' : '') +
              (longest > 80 || lines > 3 ? ' dense' : '') +
              (longest > 220 || lines > 7 ? ' very-dense' : '')
            }
            dir="auto"
          >
            {captions.map((text, i) => (
              <div key={i}>
                <span>{text}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="transport">
          <button
            type="button"
            title={toggleLabel}
            className="icon transport-play"
            onClick={editor.toggle}
            disabled={lock}
            aria-label={toggleLabel}
          >
            <Icon name={s.playing ? 'pause' : 'play'} size={24} />
          </button>
          <TimeValue
            className="clock"
            label="Go to video time"
            value={time}
            disabled={lock}
            min={0}
            max={p.duration}
            pause={editor.pause}
            change={editor.seek}
            report={editor.notify}
          />
          <div
            className="timeline"
            style={{ '--progress': (time / p.duration) * 100 + '%' } as CSSProperties}
          >
            <div className="rail">
              <i />
              {mark !== undefined && !before && (
                <b className="cut-tick" style={{ left: (mark / p.duration) * 100 + '%' }} />
              )}
            </div>
            <input
              aria-label="Seek video"
              type="range"
              min="0"
              max={p.duration}
              step="1"
              value={time}
              disabled={lock}
              aria-valuetext={prettyTime(time) + ' seconds of ' + prettyTime(p.duration)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                  e.preventDefault()
                  const d = e.key === 'ArrowLeft' ? -1 : 1
                  if (e.shiftKey) editor.seek(time + d * 1000)
                  else if (s.draft) editor.seek(time + d * Math.round(1000 / (p.inspector.fps || 100)))
                  else editor.step(d)
                }
              }}
              onChange={(e) => editor.seek(Number(e.target.value))}
            />
          </div>
          <button
            type="button"
            className="icon audio"
            title={s.muted ? 'Unmute' : 'Mute'}
            aria-label={s.muted ? 'Unmute' : 'Mute'}
            onClick={editor.mute}
          >
            <Icon name={s.muted ? 'muted' : 'volume'} size={21} />
          </button>
          <button
            type="button"
            className="icon fullscreen"
            title={expanded ? 'Exit fullscreen' : 'Fullscreen'}
            aria-label={expanded ? 'Exit fullscreen' : 'Fullscreen'}
            onClick={fullscreen}
          >
            <Icon name={expanded ? 'restore' : 'full'} size={21} />
          </button>
        </div>
      </div>
      {s.phase === 'review' && (
        <div className="preview-status" role="status">
          <Icon name={s.replaying ? 'play' : 'mark'} size={16} />
          {s.replaying
            ? 'Playing the proposed edit'
            : s.draft?.origin === 'frame'
              ? 'Preview only. Apply to keep this timing.'
              : s.playing
                ? 'Marked. Listen for the replay.'
                : 'Preview only. Apply to keep this timing.'}
        </div>
      )}
      {p.sample === 'Mars' &&
        (s.phase === 'browse' || s.phase === 'armed' || s.phase === 'holding') &&
        !editor.changed && (
          <div className="source-credit">
            Courtesy NASA/JPL-Caltech. Shortened footage. Early caption recreated.
          </div>
        )}
      {editor.changed && (s.phase === 'browse' || s.phase === 'applied') && (
        <div className="compare" role="group" aria-label="Compare subtitle versions">
          <button aria-pressed={before} onClick={() => editor.compare(true)}>
            Original
          </button>
          <button aria-pressed={!before} onClick={() => editor.compare(false)}>
            Edited
          </button>
          {s.change && (
            <button onClick={editor.playEdit} className="watch">
              <Icon name={s.playing ? 'pause' : 'restart'} size={16} />
              {s.playing ? 'Pause' : 'Play this edit'}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
