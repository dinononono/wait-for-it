import { useEffect, useState } from 'react'
import { type Editor, type Session } from './editor'
import { disposeProject, sampleProject, type Project } from './media'
import { choices, samples, type Sample } from './samples'
import { serializeSrt } from './subtitles'
import { Icon } from './icons'
import { FileName } from './FileName'
import { Dialog } from './Dialogs'

export function SampleTabs({
  editor,
  open,
  busy,
}: {
  editor: Editor
  open: (s: Sample) => void
  busy: boolean
}) {
  return (
    <div className="sample-tabs" role="group" aria-label="Try a sample">
      <span>Samples</span>
      {choices.map((key) => {
        const current = editor.project.sample === key
        return (
          <button
            type="button"
            key={key}
            aria-pressed={current}
            disabled={busy}
            title={current ? 'Restart this sample' : 'Open ' + samples[key].label}
            onClick={(e) => {
              e.currentTarget.blur()
              open(key)
            }}
          >
            {samples[key].label}
          </button>
        )
      })}
    </div>
  )
}

export function SwitchSample({
  editor,
  sample,
  close,
  loaded,
}: {
  editor: Editor
  sample: Sample
  close: () => void
  loaded: (p: Project) => void
}) {
  const [confirmed, confirm] = useState(!editor.dirty)
  useEffect(() => {
    if (!confirmed) return
    let live = true
    sampleProject(sample).then(
      (p) => {
        if (live) loaded(p)
        else disposeProject(p)
      },
      () => {
        if (!live) return
        close()
        editor.notify('The sample couldn’t open. Your current edit is still here.')
      },
    )
    return () => {
      live = false
    }
  }, [confirmed, editor, sample, loaded, close])
  if (confirmed)
    return (
      <div className="switch-wait" role="status">
        Opening {samples[sample].label}…
      </div>
    )
  return (
    <Dialog title="Replace this edit?" kind="confirm-files" close={close}>
      <p>
        Opening {samples[sample].label} will discard your unexported changes. Your source files will stay
        intact.
      </p>
      <div className="confirm-actions">
        <button onClick={close}>Keep editing</button>
        <button className="primary" onClick={() => confirm(true)}>
          Discard and open
        </button>
      </div>
    </Dialog>
  )
}

export function FileFlow({ editor, state: s, open }: { editor: Editor; state: Session; open: () => void }) {
  const p = editor.project
  function downloadOriginal() {
    const href = URL.createObjectURL(
      new Blob([serializeSrt(p.srt)], { type: 'application/x-subrip;charset=utf-8' }),
    )
    const a = document.createElement('a')
    a.href = href
    a.download = p.subName
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(href), 30000)
  }
  const source = (video: boolean) => {
    const name = video ? p.name : p.subName
    const icon = <Icon name={video ? 'film' : 'srt'} size={18} />
    const title = 'Download sample ' + (video ? 'video' : 'subtitles') + ' — ' + name
    const content = (
      <>
        {icon}
        <FileName name={name} />
      </>
    )
    if (!p.sample)
      return (
        <button
          className={video ? 'filename' : 'subname'}
          title={name}
          aria-label={'Change files, ' + name}
          onClick={open}
        >
          {content}
        </button>
      )
    if (video)
      return (
        <a className="filename" title={title} aria-label={'Download ' + name} href={p.url} download={name}>
          {content}
        </a>
      )
    return (
      <button className="subname" title={title} aria-label={'Download ' + name} onClick={downloadOriginal}>
        {content}
      </button>
    )
  }
  const output = editor.exportName
  return (
    <div className="file-flow" role="group" aria-label="Video and subtitle inputs, new subtitle output">
      {source(true)}
      <span className="join" aria-hidden="true">
        +
      </span>
      {source(false)}
      <Icon name="right" size={20} />
      <span className={'output-name' + (editor.changed ? ' changed' : '')} title={output}>
        <span className="sr-only">New subtitle file </span>
        <FileName name={output} output />
        {(s.exported || (s.saved && editor.changed)) && <Icon name="check" size={17} />}
      </span>
    </div>
  )
}
