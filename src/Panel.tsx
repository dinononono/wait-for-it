import {
  Fragment,
  useMemo,
  useRef,
  useState,
  useEffect,
  type PointerEvent as ReactPointer,
  type CSSProperties,
} from 'react'
import { Editor, gapDuration, previewPlan, rangeText, type Session, type Draft } from './editor'
import {
  clamp,
  plainText,
  prettyTime,
  promptWord,
  wordsOf,
  type Cue,
  type Word,
  type Split,
} from './subtitles'
import { wavePath } from './timing'
import { samples, exercise } from './samples'
import { Icon, SpaceGlyph } from './icons'
import { TimeValue } from './TimeValue'

type PanelProps = { editor: Editor; state: Session; onList: () => void; onRevise: () => void }

function CueInfo({ editor, state: s, onList }: PanelProps) {
  const multi = s.cues.length > 1
  return (
    <div className="cue-info">
      <button
        className="timecode jump"
        disabled={s.phase === 'holding'}
        title="Jump to caption start"
        onClick={(e) => {
          if (s.phase === 'browse') editor.browse(s.index)
          else {
            editor.pause()
            editor.seek(editor.cue.start)
          }
          e.currentTarget.blur()
        }}
      >
        {rangeText(editor.cue)}
      </button>
      {multi && (
        <div className="cue-nav">
          <button
            className="icon"
            disabled={!s.index || s.phase === 'holding'}
            aria-label="Previous caption"
            onClick={() => editor.browse(s.index - 1)}
          >
            <Icon name="back" size={18} />
          </button>
          <button
            className="count"
            disabled={s.phase === 'holding'}
            title="Show all captions"
            aria-label={'Show all captions, ' + (s.index + 1) + ' / ' + s.cues.length}
            onClick={onList}
          >
            {s.index + 1} / {s.cues.length}
          </button>
          <button
            className="icon"
            disabled={s.index === s.cues.length - 1 || s.phase === 'holding'}
            aria-label="Next caption"
            onClick={() => editor.browse(s.index + 1)}
          >
            <Icon name="next" size={18} />
          </button>
        </div>
      )}
    </div>
  )
}

function Selectable({
  cue,
  offset,
  hint,
  onPick,
  accent = false,
}: {
  cue: Cue
  offset?: number
  hint?: number
  onPick: (w: Word) => void
  accent?: boolean
}) {
  const parts = useMemo(() => wordsOf(cue.text), [cue.text])
  const [hot, setHot] = useState<number | null>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const length = plainText(cue.text).length
  const size = length > 140 ? ' small' : length > 64 ? ' medium' : length > 28 ? ' reduced' : ''
  useEffect(() => {
    if (wrap.current) wrap.current.scrollTop = 0
    setHot(null)
  }, [cue.id])
  return (
    <div
      ref={wrap}
      dir="auto"
      className={'words' + size + (accent ? ' accent' : '')}
      onPointerLeave={() => setHot(null)}
      onBlur={() => setHot(null)}
    >
      {parts.map((word, i) => {
        const selected = offset !== undefined && word.from >= offset
        const lead = hint !== undefined && word.from === hint && (offset === undefined || offset === hint)
        const hover = hot !== null && i >= hot
        return (
          <Fragment key={word.from}>
            <span className={selected && word.from !== offset ? 'selected-space' : ''}>{word.before}</span>
            <button
              type="button"
              className={
                'word' +
                (selected ? ' selected' : '') +
                (lead ? ' example' : '') +
                (hover ? ' hovered' : '')
              }
              aria-pressed={selected}
              onPointerEnter={(e) => {
                if (e.pointerType !== 'touch') setHot(i)
              }}
              onFocus={() => setHot(i)}
              onClick={(e) => {
                e.currentTarget.blur()
                setHot(null)
                onPick(word)
              }}
            >
              {word.text}
            </button>
          </Fragment>
        )
      })}
    </div>
  )
}

function PlayButton({ state: s, editor }: PanelProps) {
  const first = s.intro === 'ready'
  return (
    <button
      type="button"
      className="preview-action"
      onClick={(e) => {
        e.currentTarget.blur()
        editor.toggle()
      }}
      aria-description={'Original sample, ' + Math.round(editor.project.duration / 1000) + ' seconds'}
    >
      <Icon name={s.playing ? 'pause' : 'play'} size={21} />
      {s.playing ? 'Pause original' : first ? 'Play original' : 'Resume original'}
      <span aria-hidden="true" data-time={Math.round(editor.project.duration / 1000) + ' s'} />
    </button>
  )
}

// Only the two practice clips have a cold open. No answer in the transcript,
// in the accessible name, or in a cue list until the clip starts.
function Intro(props: PanelProps) {
  const { editor, state: s } = props
  const info = samples[editor.project.sample!]
  return (
    <div className="selection-panel intro">
      <div className="cue-info intro-context">{info.context}</div>
      <div className="selection-text">
        <h2>
          {info.question[0]} <em>{info.question[1]}</em>
        </h2>
        <p>{info.instruction}</p>
      </div>
      <div className="instruction">
        <PlayButton {...props} />
        <div className="other-actions">
          <button
            onClick={(e) => {
              e.currentTarget.blur()
              editor.showIssue()
            }}
          >
            {s.intro === 'ready' ? 'Skip to edit' : 'Edit caption'}
            <Icon name="right" size={16} />
          </button>
        </div>
      </div>
    </div>
  )
}

function Keycap({ editor, state: s }: { editor: Editor; state: Session }) {
  const down = s.phase === 'holding'
  const tapping = s.gesture === 'tap'
  const pointer = useRef<number | null>(null)
  function press(event: ReactPointer<HTMLButtonElement>) {
    if (tapping || down || event.button !== 0 || !event.isPrimary) return
    event.preventDefault()
    pointer.current = event.pointerId
    event.currentTarget.setPointerCapture(event.pointerId)
    editor.begin('pointer')
  }
  function release(event: ReactPointer<HTMLButtonElement>) {
    if (event.pointerId !== pointer.current) return
    pointer.current = null
    editor.release('pointer')
  }
  function cancel() {
    if (pointer.current === null) return
    pointer.current = null
    if (editor.current().gesture === 'pointer') editor.cancel()
  }
  return (
    <button
      type="button"
      className={'keycap' + (down ? ' down' : '')}
      data-space-key
      aria-keyshortcuts="Space"
      aria-describedby="hold-caption"
      aria-pressed={down}
      onPointerDown={press}
      onPointerUp={release}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        if (tapping) editor.release('tap')
        else if (e.detail === 0 && !down) editor.begin('tap')
      }}
    >
      {tapping ? (
        'Mark now'
      ) : down ? (
        <>
          <span className="desktop-verb">Space</span>
          <span className="touch-verb">Holding</span>
        </>
      ) : (
        <>
          <span className="desktop-verb">Hold Space to play</span>
          <span className="touch-verb">Hold here to play</span>
        </>
      )}
      {!tapping && <SpaceGlyph />}
    </button>
  )
}

function SelectPanel(props: PanelProps) {
  const { editor, state: s } = props
  if (s.intro) return <Intro {...props} />
  const armed = s.phase === 'armed'
  const holding = s.phase === 'holding'
  const tap = s.gesture === 'tap'
  const word = s.selection?.word ?? ''
  const short = Array.from(word).length > 22 ? Array.from(word).slice(0, 20).join('') + '…' : word
  const ordinal = s.selection?.ordinal
  const guide = !editor.changed ? exercise(editor.project.sample, editor.cue) : null
  const target = !!guide && guide.target.from === s.selection?.offset
  const prompt = ordinal
    ? 'Release on the ' + ordinal + ' “' + short + '”.'
    : 'Release when you hear “' + short + '”.'
  const mutedFrame = target && guide && s.muted
  const visual = editor.project.sample === 'Race' && mutedFrame
  const action = tap ? 'Mark' : 'Release'
  return (
    <div className={'selection-panel stage-' + s.phase + (guide ? ' practice' : '')}>
      <CueInfo {...props} />
      <div className="selection-text">
        {!guide && !holding && <p className="pick-instruction">Select the first word of the reveal.</p>}
        {holding ? (
          <div id="hold-caption" className={'hold-prompt reveal-in' + (ordinal ? ' ordinal' : '')}>
            <span>
              {visual ? (
                action + ' when you see'
              ) : ordinal ? (
                <>
                  {action} on <br />
                  the {ordinal}
                </>
              ) : (
                <>
                  {action} when <br />
                  you hear
                </>
              )}
            </span>
            <em className={short.length > 11 ? 'long' : short.length > 7 ? 'shorter' : ''} dir="auto">
              {short}
              {visual ? ' cross.' : word.length < 12 ? s.selection?.punctuation : ''}
            </em>
          </div>
        ) : (
          <Selectable
            cue={editor.cue}
            offset={s.selection?.offset}
            hint={guide?.target.from}
            onPick={(word) => editor.select(s.index, word)}
          />
        )}
      </div>
      <div className="instruction">
        {armed || holding ? (
          <>
            {!holding && (
              <p
                id="hold-caption"
                role="status"
                className={'prompt' + (s.retry ? ' retry' : '')}
                title={word === short ? undefined : word}
              >
                {s.retry ||
                  (visual
                    ? 'Release as Blue crosses the line.'
                    : mutedFrame
                      ? 'Unmute to listen or use the sample time.'
                      : prompt)}
              </p>
            )}
            <Keycap editor={editor} state={s} />
            <div className="other-actions">
              {armed ? (
                <>
                  <button
                    title="Play, then click Mark instead of holding Space"
                    onClick={(e) => {
                      e.currentTarget.blur()
                      editor.begin('tap')
                    }}
                  >
                    Start without holding
                  </button>
                  {mutedFrame && guide && (
                    <button className="action-link" onClick={editor.useSampleFrame}>
                      Use {prettyTime(guide.reference)} s
                    </button>
                  )}
                  <button onClick={editor.useFrame}>Use this frame</button>
                </>
              ) : (
                <button onClick={editor.cancel}>
                  Cancel <kbd>Esc</kbd>
                </button>
              )}
            </div>
          </>
        ) : guide ? (
          <>
            <button
              type="button"
              className="select-action"
              onClick={(e) => {
                e.currentTarget.blur()
                editor.select(s.index, guide.target)
              }}
            >
              Select “{guide.answer}”
            </button>
            <p className="prompt" role="status">
              {editor.project.sample === 'Race' ? 'The winner appears' : 'The answer appears'}{' '}
              {prettyTime(guide.reference - editor.cue.start)} s early.
            </p>
            <div className="other-actions">
              <button
                onClick={(e) => {
                  e.currentTarget.blur()
                  if (s.playing) editor.pause()
                  else editor.watchOriginal()
                }}
              >
                <Icon name={s.playing ? 'pause' : 'restart'} size={16} />
                {s.playing ? 'Pause original' : 'Play original'}
              </button>
              {s.cues.length > 1 && (
                <button onClick={props.onList}>
                  <Icon name="list" size={17} />
                  All captions
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="other-actions">
            <button
              onClick={(e) => {
                e.currentTarget.blur()
                editor.playCaption()
              }}
            >
              <Icon name={s.playing ? 'pause' : 'play'} size={16} />
              {s.playing ? 'Pause caption' : 'Play caption'}
            </button>
            <button onClick={props.onList}>
              <Icon name="list" size={17} />
              All captions
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

const originLabel = (d: Draft) =>
  d.origin === 'frame' ? 'Your frame' : d.origin === 'mark' ? 'Your mark' : 'Your release'

function Waveform({ editor, draft: d }: { editor: Editor; draft: Draft }) {
  const [drag, setDrag] = useState<[number, number] | null>(null)
  const minimum = editor.cue.start + gapDuration(d) + 1
  const maximum = editor.bound - 1
  // A step across a minute or an hour must not change the control layout.
  const clock = maximum >= 3_600_000 ? ' long-clock hour-clock' : maximum >= 60_000 ? ' long-clock' : ''
  const anchor = d.suggestion ?? d.mark
  const left = Math.min(d.mark, d.cut, anchor),
    right = Math.max(d.mark, d.cut, anchor)
  const width = Math.max(1, Math.min(maximum - minimum, Math.max(780, right - left + 370)))
  const center = clamp((anchor + d.mark) / 2, right - width * 0.5 + 80, left + width * 0.5 - 80)
  const start = clamp(Math.round(center - width * 0.5), minimum, maximum - width)
  const [from, to] = drag ?? [start, start + width]
  const pos = (time: number) => clamp(((time - from) / Math.max(1, to - from)) * 100, 0, 100) + '%'
  const path = useMemo(() => wavePath(d.wave, from, to), [d.wave, from, to])
  const hasDiff = Math.abs(d.mark - d.cut) > 1
  const wasSuggested = !d.manual && d.suggestion != null
  function place(e: ReactPointer<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const fraction = clamp((e.clientX - box.left) / box.width, 0, 1)
    const t = from + fraction * (to - from)
    if (e.type === 'pointerdown' && Math.abs(t - d.mark) < ((to - from) * 9) / box.width)
      editor.adjust(d.mark, false)
    else editor.adjust(t)
  }
  return (
    <div className="wave-wrap">
      <div
        className="wave"
        aria-label="Adjust reveal time"
        role="slider"
        tabIndex={0}
        aria-valuemin={minimum}
        aria-valuemax={maximum}
        aria-valuenow={d.cut}
        aria-valuetext={prettyTime(d.cut, true) + ' seconds'}
        onKeyDown={(e) => {
          if (e.key === 'Home' || e.key === 'End') {
            e.preventDefault()
            editor.adjust(e.key === 'Home' ? minimum : maximum, false)
          }
          if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'].includes(e.key)) {
            e.preventDefault()
            editor.step((e.key.endsWith('Up') ? 1 : -1) * (e.key.startsWith('Page') ? 5 : 1))
          }
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return
          e.preventDefault()
          e.currentTarget.setPointerCapture(e.pointerId)
          setDrag([from, to])
          place(e)
        }}
        onPointerMove={(e) => {
          if (drag && e.currentTarget.hasPointerCapture(e.pointerId)) place(e)
        }}
        onPointerCancel={() => setDrag(null)}
        onPointerUp={() => setDrag(null)}
        onLostPointerCapture={() => setDrag(null)}
      >
        <svg viewBox="0 0 500 100" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 50H500" stroke="currentColor" vectorEffect="non-scaling-stroke" strokeWidth="1.35" />
          {path ? (
            <path d={path} fill="currentColor" />
          ) : (
            <path
              d="M0 50H500"
              stroke="currentColor"
              strokeWidth="7"
              strokeDasharray="1 12"
              opacity=".55"
            />
          )}
        </svg>
        {hasDiff && <span className="marker raw" style={{ left: pos(d.mark) }} />}
        <span className="marker cut" style={{ left: pos(d.cut) }} />
      </div>
      <div className={'mark-details' + clock}>
        <div className="primary-time">
          <span>
            {d.loading && !d.manual
              ? 'Checking audio…'
              : wasSuggested
                ? 'Suggested start'
                : d.manual
                  ? 'Adjusted start'
                  : 'Reveal start'}
          </span>
          <TimeValue
            value={d.cut}
            label="Set exact reveal time"
            min={minimum}
            max={maximum}
            exact={!!(d.cut % 10)}
            pause={editor.pause}
            report={editor.notify}
            change={(time) => editor.adjust(time, false)}
          />
        </div>
        <div className="nudge">
          <button
            className="icon"
            title={'Earlier (' + (d.grid.fps ? '1 frame' : '10 ms') + ')'}
            aria-label="Move earlier"
            onClick={(e) => {
              editor.step(-1)
              e.currentTarget.blur()
            }}
          >
            <Icon name="left" size={18} />
          </button>
          <button
            className="icon"
            title={'Later (' + (d.grid.fps ? '1 frame' : '10 ms') + ')'}
            aria-label="Move later"
            onClick={(e) => {
              editor.step(1)
              e.currentTarget.blur()
            }}
          >
            <Icon name="right" size={18} />
          </button>
        </div>
        <button
          type="button"
          className="original-time"
          onClick={(e) => {
            editor.adjust(d.mark, false)
            e.currentTarget.blur()
          }}
          title={'Restore ' + originLabel(d).toLowerCase()}
        >
          <span>{originLabel(d)}</span>
          <strong>{prettyTime(d.mark, !!(d.mark % 10))} s</strong>
          {hasDiff && <Icon name="restart" size={14} />}
        </button>
        {d.manual && d.suggestion != null && d.suggestion !== d.cut && (
          <button className="use-suggestion" onClick={() => editor.adjust(d.suggestion!, false)}>
            Use {prettyTime(d.suggestion)} s
          </button>
        )}
      </div>
    </div>
  )
}

type ReadingProps = {
  plan: Split
  draft: Draft
  editor: Editor
  onRevise: () => void
}

function ReviewNote({ plan, draft: d, editor, onRevise }: ReadingProps) {
  const issue = plan.reveal.fast ? plan.reveal : plan.setup?.fast ? plan.setup : null
  const label = plan.reveal.fast ? 'Reveal' : 'Setup'
  const warn =
    issue &&
    (issue.ms < 700
      ? label + ' lasts only ' + prettyTime(issue.ms, issue.ms < 100) + ' s.'
      : label + ' is ' + issue.cps.toFixed(1) + ' characters/s.')
  const guide = !editor.changed && exercise(editor.project.sample, editor.cue)
  const practiceHint =
    guide &&
    editor.current().selection?.offset === guide.target.from &&
    !d.loading &&
    !d.manual &&
    !d.wording &&
    Math.abs(d.cut - guide.reference) > 200
      ? guide
      : null
  // The first still deliberately shows the problem. If a learner takes it
  // as the cut, offer the same reference used after an early release.
  // This is a visible, optional action. It never changes the detector.
  const reference = practiceHint && (
    <button
      type="button"
      className="action-link"
      title="Use the sample timing"
      onClick={() => editor.adjust(practiceHint.reference, false)}
    >
      {prettyTime(practiceHint.reference)} s
    </button>
  )
  const check = d.suggestion === null && !d.loading && !d.manual && d.origin !== 'frame'
  const manualHint = (d.wave ? 'No clear pause.' : 'Audio unavailable.') + ' Check timing.'
  return (
    <div className="review-note">
      {issue ? (
        <p className="warning" role="alert">
          <Icon name="warning" size={16} />
          <span>
            {warn}{' '}
            {check && !reference ? (
              <span className="check-timing">{manualHint}</span>
            ) : issue.ms < 700 ? (
              reference ? (
                <>Try {reference}.</>
              ) : (
                'Adjust timing.'
              )
            ) : (
              <>
                <button className="action-link" onClick={onRevise}>
                  Edit wording
                </button>{' '}
                or {reference ? <>try {reference}.</> : 'adjust timing.'}
              </>
            )}
          </span>
        </p>
      ) : d.wording ? (
        <p className="check-timing">
          Wording edited.{' '}
          <button className="action-link" onClick={onRevise}>
            Review text
          </button>
        </p>
      ) : reference ? (
        <p className="check-timing" role="status">
          <span>
            {editor.project.sample === 'Race' ? 'Blue crosses at ' : 'The second “Touchdown” starts at '}
            {reference}.
          </span>
        </p>
      ) : check ? (
        <p className="check-timing" role="status">
          {manualHint}
        </p>
      ) : !d.manual && d.suggestion != null && d.mark !== d.cut ? (
        <p className="timing-offset" role="status">
          <strong>{Math.abs(d.cut - d.mark)} ms</strong> {d.cut < d.mark ? 'before' : 'after'}{' '}
          {d.origin === 'release' ? 'your release' : 'your mark'}
        </p>
      ) : null}
    </div>
  )
}

function Reading({ plan, draft: d, editor, onRevise }: ReadingProps) {
  return (
    <div className="readings">
      <div className="read-row">
        <button
          type="button"
          className="speeds"
          onClick={onRevise}
          title="Edit wording (E) · Speed in characters per second, including spaces"
          aria-description="Edit wording. Speed in characters per second."
          aria-keyshortcuts="E"
        >
          {plan.setup && (
            <>
              <span>Setup</span> {prettyTime(plan.setup.ms)} s · {plan.setup.cps.toFixed(1)} cps
            </>
          )}
          {plan.setup && <br />}
          <span>Reveal</span> {prettyTime(plan.reveal.ms)} s · {plan.reveal.cps.toFixed(1)} cps
          <Icon name="edit" size={15} />
        </button>
        {plan.setup && (
          <label className="gap">
            <span>Gap</span> <span>{gapDuration(d)} ms</span>
            <Icon name="chevron" size={14} />
            <select
              value={d.gapFrames}
              aria-label="Gap before the reveal"
              onChange={(e) => editor.setGap(Number(e.target.value))}
            >
              {[0, 1, 2, 3].map((n) => (
                <option key={n} value={n}>
                  {n === 0
                    ? 'No gap'
                    : d.grid.fps
                      ? n +
                        ' frame' +
                        (n > 1 ? 's' : '') +
                        ' · ' +
                        gapDuration({ ...d, gapFrames: n }) +
                        ' ms'
                      : n * 10 + ' ms'}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </div>
  )
}

function Review({ editor, state: s, onRevise }: PanelProps) {
  const d = s.draft!,
    selection = s.selection!
  const plan = useMemo(() => previewPlan(editor.cue, selection, d), [editor, selection, d])
  const word = d.wording ? promptWord(wordsOf(d.wording.reveal)[0]?.text ?? selection.word) : selection.word
  return (
    <div className="review-panel">
      <div className="review-heading">
        <h2 className={word.length > 10 ? 'smaller' : ''}>
          When should <em dir="auto">‘{word}’</em> start?
        </h2>
        <button
          className="icon exit"
          onClick={editor.cancel}
          title="Discard preview (Esc)"
          aria-label="Discard preview"
        >
          <Icon name="close" />
        </button>
      </div>
      <ReviewNote plan={plan} draft={d} editor={editor} onRevise={onRevise} />
      <Waveform editor={editor} draft={d} />
      <Reading plan={plan} draft={d} editor={editor} onRevise={onRevise} />
      <div className="commit">
        <button
          className="replay"
          onClick={(e) => {
            e.currentTarget.blur()
            editor.replay()
          }}
          title="Replay (Space)"
        >
          <Icon name={s.replaying ? 'pause' : 'play'} size={21} />
          {s.replaying ? 'Pause replay' : 'Replay'}
        </button>
        <button className="primary" onClick={editor.apply} title="Apply (Enter)" aria-keyshortcuts="Enter">
          {s.revision ? 'Update edit' : plan.first ? 'Apply split' : 'Apply timing'}
        </button>
      </div>
    </div>
  )
}

function Applied({ editor, state: s, onList }: PanelProps) {
  const { plan, afterIndex, beforeIndex } = s.change!
  const title = plan.first ? 'Caption split' : 'Caption delayed'
  return (
    <div className="applied-panel reveal-in">
      <div className="split-entries" style={{ '--line-count': plan.first ? 2 : 1 } as CSSProperties}>
        {[...(plan.first ? [beforeIndex] : []), afterIndex].map((index, i) => {
          const cue = s.cues[index]
          return (
            <div className="split-entry" key={cue.id}>
              <button
                className="timecode jump"
                title="Jump to caption start"
                onClick={(e) => {
                  editor.pause()
                  editor.seek(cue.start)
                  e.currentTarget.blur()
                }}
              >
                {rangeText(cue)}
              </button>
              <Selectable
                cue={cue}
                onPick={(word) => editor.select(index, word)}
                accent={!!i || !plan.first}
              />
            </div>
          )
        })}
      </div>
      <div className="applied-info">
        <button
          className="delay"
          onClick={editor.reopen}
          title="Adjust this edit (R)"
          aria-label={prettyTime(plan.delay, !!(plan.delay % 10)) + ' s later. Adjust this edit'}
        >
          {prettyTime(plan.delay, !!(plan.delay % 10))} s later
          <Icon name="edit" size={18} />
        </button>
        <div className="result-line">
          <span>{title}</span>
          <button onClick={editor.undo}>Undo</button>
          <button className="more-cues" onClick={onList}>
            <Icon name="list" size={17} />
            All captions
          </button>
        </div>
      </div>
    </div>
  )
}

export function Panel(props: PanelProps) {
  const { state } = props
  return (
    <section className={'edit-panel ' + state.phase} aria-label="Subtitle editor">
      {state.phase === 'review' ? (
        <Review {...props} />
      ) : state.phase === 'applied' ? (
        <Applied {...props} />
      ) : (
        <SelectPanel {...props} />
      )}
    </section>
  )
}
