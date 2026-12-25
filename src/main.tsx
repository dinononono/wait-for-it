import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { Editor } from './editor'
import { disposeProject, type Project } from './media'
import { DropPage } from './ImportFiles'
import { Shortcuts, Start, Wordmark } from './Start'
import { Player } from './Player'
import { Panel } from './Panel'
import { Dialog, HelpDialog, ListDialog, OpenDialog, WordingDialog } from './Dialogs'
import { Icon } from './icons'
import { FileFlow, SampleTabs, SwitchSample } from './ProjectBar'
import { type Sample } from './samples'
import './styles.css'
import './start.css'

type Modal = Sample | 'home' | 'open' | 'list' | 'help' | 'wording' | null

function useControls(editor: Editor, modal: Modal, show: (kind: Modal) => void) {
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (modal || event.defaultPrevented || event.isComposing || event.altKey) return
      const target = event.target as HTMLElement
      if (target?.closest('textarea, input:not([type=range]),select,[contenteditable=true]')) return
      const s = editor.current()
      if (event.metaKey || event.ctrlKey) {
        if (!['z', 's', 'o'].includes(event.key.toLowerCase())) return
        event.preventDefault()
        if (event.repeat) return
        if (event.key.toLowerCase() === 'z') event.shiftKey ? editor.redo() : editor.undo()
        if (event.key.toLowerCase() === 'o') show('open')
        if (event.key.toLowerCase() === 's') editor.exportSrt()
        return
      }
      if (event.key === 'Escape') {
        if (document.fullscreenElement) return
        event.preventDefault()
        editor.cancel()
        return
      }
      if (event.key === '?') {
        event.preventDefault()
        show('help')
        return
      }
      if (event.key.toLowerCase() === 'r' && s.phase === 'applied' && !event.repeat) {
        event.preventDefault()
        editor.reopen()
        return
      }
      if (event.key.toLowerCase() === 'e' && s.phase === 'review') {
        event.preventDefault()
        show('wording')
        return
      }
      if (event.code === 'Space' || event.key === ' ') {
        if (event.repeat) {
          event.preventDefault()
          return
        }
        if (target.closest('button:focus-visible:not([data-space-key])') && s.phase !== 'holding') return
        event.preventDefault()
        if (s.phase === 'armed') editor.begin('keyboard')
        else if (s.phase === 'holding') {
          if (s.gesture === 'tap') editor.release('tap')
        } else if (s.phase === 'review') editor.replay()
        else editor.toggle()
        return
      }
      if (
        event.key === 'Enter' &&
        s.phase === 'review' &&
        !event.repeat &&
        !target.closest('button:focus-visible')
      ) {
        event.preventDefault()
        editor.apply()
      }
      if (
        (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
        !target.matches('input[type=range]')
      ) {
        event.preventDefault()
        editor.step((event.key === 'ArrowRight' ? 1 : -1) * (event.shiftKey ? 5 : 1))
      }
    }
    function keyup(event: KeyboardEvent) {
      if ((event.code === 'Space' || event.key === ' ') && editor.current().gesture === 'keyboard') {
        event.preventDefault()
        editor.release('keyboard')
      }
    }
    function blur() {
      if (editor.current().phase === 'holding') editor.cancel()
      else if (editor.current().phase === 'review') editor.pause()
    }
    function hidden() {
      if (document.hidden) {
        blur()
        editor.pause()
      }
    }
    function unload(event: BeforeUnloadEvent) {
      if (editor.dirty) {
        event.preventDefault()
        event.returnValue = true
      }
    }
    window.addEventListener('keydown', keydown)
    window.addEventListener('keyup', keyup)
    window.addEventListener('blur', blur)
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('beforeunload', unload)
    return () => {
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', keyup)
      window.removeEventListener('blur', blur)
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('beforeunload', unload)
    }
  }, [editor, modal, show])
}

function Workspace({
  editor,
  loaded,
  home,
}: {
  editor: Editor
  loaded: (p: Project) => void
  home: () => void
}) {
  const state = useSyncExternalStore(editor.subscribe, editor.current)
  const [modal, setModal] = useState<Modal>(null)
  const [files, setFiles] = useState<File[]>([])
  const show = useCallback(
    (kind: Modal) => {
      if (kind && editor.current().phase === 'holding') editor.cancel()
      if (kind) editor.pause()
      setFiles([])
      setModal(kind)
    },
    [editor],
  )
  const close = useCallback(() => setModal(null), [])
  const switching = modal === 'Race' || modal === 'Mars'
  useControls(editor, modal, show)
  const p = editor.project
  const committed = editor.changed && !state.saved
  const inProgress = state.phase === 'holding' || state.phase === 'review'
  useEffect(() => {
    if (p.srt.cues.some((c) => c.end > p.duration + 100))
      editor.notify('Some captions extend beyond this video. All original timings are kept on export.')
  }, [p, editor])
  return (
    <DropPage
      receive={
        modal
          ? undefined
          : (incoming) => {
              show('open')
              setFiles(incoming)
            }
      }
    >
      <div className="shell" inert={switching}>
        <header className="masthead">
          <div className="brand">
            <Wordmark home={() => (editor.dirty ? show('home') : home())} />
            <SampleTabs editor={editor} open={show} busy={switching || state.phase === 'holding'} />
          </div>
          <nav aria-label="Project tools">
            <button className="open-files" onClick={() => show('open')} aria-label="Open files">
              <Icon name="folder" size={22} />
              <span>Open files</span>
            </button>
            <span className="divider" />
            <button
              className="icon undo"
              disabled={!editor.canUndo && !inProgress && state.phase !== 'armed'}
              aria-label={inProgress || state.phase === 'armed' ? 'Cancel edit' : 'Undo'}
              title={inProgress || state.phase === 'armed' ? 'Cancel edit' : 'Undo'}
              onClick={editor.undo}
            >
              <Icon name="undo" size={24} />
            </button>
            {editor.canRedo && !inProgress && (
              <button className="icon redo" onClick={editor.redo} aria-label="Redo" title="Redo">
                <Icon name="redo" size={22} />
              </button>
            )}
            <button
              className={'export' + (committed ? ' ready' : '')}
              disabled={!!editor.exportBlocker}
              onClick={editor.exportSrt}
              title={editor.exportBlocker ?? 'Download ' + editor.exportName}
            >
              Export SRT
              <Icon name={state.exported ? 'check' : 'download'} size={21} />
            </button>
          </nav>
        </header>
        <main className="workbench">
          <Player editor={editor} state={state} />
          <Panel
            editor={editor}
            state={state}
            onList={() => show('list')}
            onRevise={() => show('wording')}
          />
        </main>
        <footer className="foot">
          <FileFlow editor={editor} state={state} open={() => show('open')} />
          <span className={state.exported ? 'receipt' : 'privacy'} role="status">
            {state.exported ? (
              <>
                <span className="sr-only">SRT exported. The video is unchanged.</span>Open the new SRT with
                your original video.
              </>
            ) : (
              <>
                <Icon name="lock" size={16} />
                Files stay on this device
              </>
            )}
          </span>
          <Shortcuts open={() => show('help')} />
        </footer>
      </div>
      <div role="status" aria-live="polite" className="notices">
        {!modal && state.message && <span key={state.message}>{state.message}</span>}
      </div>
      <div className="sr-only" aria-live="polite">
        {state.phase === 'review'
          ? 'Review the reveal. Use arrow keys to adjust, Space to replay, or Enter to apply.'
          : state.phase === 'applied'
            ? 'Edit applied. Press R to adjust it, or export SRT to save.'
            : state.phase === 'armed'
              ? 'Hold Space to play. Release on ' +
                (state.selection?.ordinal ? 'the ' + state.selection.ordinal + ' ' : '') +
                state.selection?.word
              : ''}
      </div>
      {switching && <SwitchSample editor={editor} sample={modal} close={close} loaded={loaded} />}
      {modal === 'home' && (
        <Dialog title="Leave this project?" kind="confirm-files" close={close}>
          <p>
            Returning to the start will discard unexported changes. Your original files will stay intact.
          </p>
          <div className="confirm-actions">
            <button onClick={close}>Keep editing</button>
            <button className="primary" onClick={home}>
              Discard and leave
            </button>
          </div>
        </Dialog>
      )}
      {modal === 'open' && <OpenDialog files={files} editor={editor} close={close} loaded={loaded} />}
      {modal === 'list' && <ListDialog editor={editor} close={close} />}
      {modal === 'help' && <HelpDialog close={close} />}
      {modal === 'wording' && state.draft && <WordingDialog editor={editor} close={close} />}
    </DropPage>
  )
}

function App() {
  const [editor, setEditor] = useState<Editor>()
  const [muted, setMuted] = useState(false)
  const loaded = useCallback(
    (p: Project) => {
      setEditor((prev) => new Editor(p, prev?.current().muted ?? muted))
    },
    [muted],
  )
  useEffect(
    () => () => {
      if (editor) disposeProject(editor.project)
    },
    [editor],
  )
  if (!editor) return <Start loaded={loaded} />
  return (
    <Workspace
      key={editor.project.url}
      editor={editor}
      loaded={loaded}
      home={() => {
        setMuted(editor.current().muted)
        setEditor(undefined)
      }}
    />
  )
}

createRoot(document.getElementById('root')!).render(<App />)
