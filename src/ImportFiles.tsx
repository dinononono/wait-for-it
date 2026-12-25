import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Editor } from './editor'
import { localProject, sampleProject, disposeProject, type Project } from './media'
import type { Sample } from './samples'
import { FileName } from './FileName'
import { Icon } from './icons'
import { outputName, srtSizeIssue } from './subtitles'

const videoTypes = 'video/*,.mp4,.mkv,.mov,.m4v,.webm,.ogv'
const subTypes = '.srt,application/x-subrip'
export const pairTypes = videoTypes + ',' + subTypes

export function collect(files: File[]) {
  const subs = files.filter((f) => /\.srt$/i.test(f.name))
  const videos = files.filter(
    (f) =>
      !/\.srt$/i.test(f.name) &&
      (f.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv|mkv)$/i.test(f.name)),
  )
  let warning = ''
  if (videos.length > 1 || subs.length > 1)
    warning = 'Open one video and one SRT at a time. Check the selected pair.'
  else if (videos.length + subs.length !== files.length) warning = 'Choose a video and a UTF-8 .srt file.'
  return { file: videos[0] as File | undefined, sub: subs[0] as File | undefined, warning }
}

// Both the empty desk and the replacement dialog use this transaction.
// Until validation finishes, the current project and its undo stack stay live.
export function useProjectFiles(loaded: (p: Project) => void, editor?: Editor, files: File[] = []) {
  const [initial] = useState(() => collect(files))
  const [file, setFile] = useState(initial.file)
  const [sub, setSub] = useState(initial.sub)
  const [existing, setExisting] = useState(!!(initial.sub && !initial.file && editor))
  const [error, setError] = useState(initial.warning)
  const [busy, setBusy] = useState<Sample | 'local' | null>(null)
  const [ask, setAsk] = useState<(() => void) | null>(null)
  const request = useRef(0)
  useEffect(
    () => () => {
      request.current++
    },
    [],
  )
  const current = existing ? editor?.project : undefined
  function cancel() {
    request.current++
    setBusy(null)
  }
  function clear() {
    cancel()
    setFile(undefined)
    setSub(undefined)
    setExisting(false)
    setAsk(null)
    setError('')
  }
  function receive(files: File[]) {
    if (busy || !files.length) return
    const pair = collect(files)
    if (pair.file) {
      setFile(pair.file)
      setExisting(false)
    }
    if (pair.sub) setSub(pair.sub)
    setError(pair.warning)
  }
  async function begin(create: () => Promise<Project>, kind: Sample | 'local', confirmed = false) {
    if (busy) return
    if (editor?.dirty && !confirmed) {
      setAsk(() => () => void begin(create, kind, true))
      return
    }
    setAsk(null)
    setBusy(kind)
    setError('')
    const id = ++request.current
    try {
      const next = await create()
      if (id !== request.current) disposeProject(next)
      else loaded(next)
    } catch (err) {
      if (id === request.current) {
        setBusy(null)
        setError((err as Error).message)
      }
    }
  }
  const issue = srtSizeIssue(sub?.size ?? 0)
  function open() {
    const video = current?.file ?? file
    const name = current?.name ?? file?.name
    if (video && name && sub && !issue) void begin(() => localProject(video, name, sub), 'local')
  }
  return {
    file,
    sub,
    current,
    existing,
    setExisting,
    error: issue || error,
    busy,
    clear,
    cancel,
    receive,
    open,
    ready: !!((file || current) && sub && !issue),
    sample: (n: Sample) => begin(() => sampleProject(n), n),
    confirm: ask,
    back: () => setAsk(null),
  }
}

type ImportState = ReturnType<typeof useProjectFiles>

export function FileInputs({ state, children }: { state: ImportState; children?: ReactNode }) {
  const { file, sub, current, busy, receive } = state
  const video = current?.name || file?.name
  const size = (current?.file ?? file)?.size ?? 0
  const videoLabel =
    size >= 100 * 1024 * 1024
      ? 'Original video · ' +
        (size >= 1024 ** 3 ? (size / 1024 ** 3).toFixed(2) + ' GiB' : Math.round(size / 1024 ** 2) + ' MiB')
      : 'Original video'
  return (
    <>
      <div className="file-inputs">
        {([true, false] as const).map((isVideo) => {
          const name = isVideo ? video : sub?.name
          return (
            <label key={isVideo ? 'video' : 'subtitles'} className="file-select">
              <Icon name={isVideo ? 'film' : 'srt'} size={23} />
              <span className="file-details" title={name}>
                <small>{isVideo ? videoLabel : sub ? 'Subtitles' : 'UTF-8 SRT · Up to 16 MiB'}</small>
                <FileName name={name || (isVideo ? 'Choose video' : 'Choose SRT')} />
              </span>
              <span className="file-type">{name ? 'Change' : isVideo ? 'MP4, WebM, MOV' : '.srt'}</span>
              <input
                type="file"
                aria-label={isVideo ? 'Choose video' : 'Choose subtitles'}
                accept={isVideo ? videoTypes : subTypes}
                disabled={!!busy}
                onChange={(e) => {
                  if (e.target.files?.length) receive([...e.target.files])
                  e.target.value = ''
                }}
              />
            </label>
          )
        })}
      </div>
      {children}
      <div className="export-plan">
        <Icon name="download" size={22} />
        <div>
          <small>New subtitle file</small>
          <strong dir="auto" title={sub && outputName(sub.name)}>
            {sub ? <FileName name={outputName(sub.name)} output /> : 'Edited SRT'}
          </strong>
        </div>
      </div>
    </>
  )
}

export function DropPage({
  receive,
  children,
}: {
  receive?: (files: File[]) => void
  children: ReactNode
}) {
  const [drag, setDrag] = useState(false)
  useEffect(() => {
    // Dropping outside a modal must never navigate away from an unsaved edit.
    function reject(e: DragEvent) {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault()
    }
    window.addEventListener('dragover', reject)
    window.addEventListener('drop', reject)
    return () => {
      window.removeEventListener('dragover', reject)
      window.removeEventListener('drop', reject)
    }
  }, [])
  return (
    <div
      className="page"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        e.dataTransfer.dropEffect = receive ? 'copy' : 'none'
        setDrag(!!receive)
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) setDrag(false)
      }}
      onDrop={(e) => {
        setDrag(false)
        if (!e.dataTransfer.files.length) return
        e.preventDefault()
        receive?.([...e.dataTransfer.files])
      }}
    >
      {children}
      {drag && receive && (
        <div className="drag-cover">
          <p>Drop your video and SRT here</p>
        </div>
      )}
    </div>
  )
}
