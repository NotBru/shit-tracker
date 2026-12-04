import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import Dexie from 'dexie'
import { db, getCurrentUser, makeId, NOTE_DAYS } from '../db'
import { deleteNote, leftText, saveNote, shrink } from '../notes'
import { formatDateTime } from '../time'
import { Screen, TrashButton, replace, useComputer } from '../components'
import { t } from '../i18n'

// Temp notes: text and pictures (camera or gallery), stamped with when they were made, gone a week later (db.js
// expireNotes). Mostly for Claude's log-food skill, which reads them from the backup. `done: true` once taken care of
// (logged, or nothing to log): set here or by the skill once it has logged a note, so it skips it next time.
// Each tracker has its own: `tracker: 'exercise'` (food's have none, from before trackers); the skill reads food's.

/** An object URL for a Blob, revoked when it changes or the component goes. */
function useObjectUrl(blob) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    if (!blob) return setUrl(null)
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return url
}

/** A picture: its Blob if given (not saved yet), else the stored file `id` (a placeholder until it's synced here). */
function Picture({ id, blob, name, pending, onClick }) {
  const stored = useLiveQuery(() => (blob || pending ? null : db.files.get(id)), [id, blob, pending])
  const url = useObjectUrl(blob ?? stored?.blob)
  if (pending) return <span className="note-pic missing" title={name}>…</span>
  if (!url) return <span className="note-pic missing" title={name ? t('{name}: not on this device yet: it comes with the next sync', { name }) : t('Not on this device yet: it comes with the next sync')}>…</span>
  return <img className="note-pic" src={url} alt={name ?? ''} title={name} onClick={onClick} />
}

/**
 * A note's pictures full screen, from `at`: ← and → (or a swipe) go through them, a tap closes. `pics`: [{id} or
 * {blob}, with name].
 */
function Viewer({ pics, at, onClose }) {
  const [i, setI] = useState(at)
  const go = (d) => setI((j) => Math.min(pics.length - 1, Math.max(0, j + d)))
  useEffect(() => {
    // Capture, and no default: with the editor below, the arrows mustn't also move its text cursor.
    const onKey = (e) => {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
      if (!d) return
      e.preventDefault()
      e.stopPropagation()
      go(d)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [pics.length])
  // A mostly sideways swipe of 40 px or more; the tap a swipe may end in doesn't close.
  const touch = useRef(null)
  const swiped = useRef(false)
  const onTouchStart = (e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })
  const onTouchEnd = (e) => {
    if (!touch.current) return
    const dx = e.changedTouches[0].clientX - touch.current.x
    const dy = e.changedTouches[0].clientY - touch.current.y
    touch.current = null
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return
    swiped.current = true
    setTimeout(() => (swiped.current = false), 400)
    go(dx < 0 ? 1 : -1)
  }
  const onClick = () => !swiped.current && onClose()
  return (
    <div className="modal viewer" onClick={onClick} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <Picture {...pics[i]} />
      {pics.length > 1 && <span className="viewer-count">{i + 1} / {pics.length}</span>}
    </div>
  )
}

export default function Notes({ add, tracker = 'food' }) {
  const data = useLiveQuery(async () => {
    const user = await getCurrentUser()
    const notes = (await db.notes.where('[userId+datetime]').between([user.id, Dexie.minKey], [user.id, Dexie.maxKey]).reverse().toArray())
      .filter((n) => (n.tracker ?? 'food') === tracker)
    return { user, notes }
  }, [tracker])
  const [editing, setEditing] = useState(null)
  const [viewing, setViewing] = useState(null)
  const newNote = () => setEditing({ userId: data.user.id, text: '', pictures: [], pictureNames: {}, ...(tracker !== 'food' && { tracker }) })
  // Opened with ?new (the homescreen's +): straight into a new note, once; the flag leaves the URL.
  const added = useRef(false)
  useEffect(() => {
    if (!add || !data || added.current) return
    added.current = true
    newNote()
    replace(tracker === 'food' ? '/notes' : `/notes?tracker=${tracker}`)
  }, [add, data])

  if (!data) return null
  return (
    <Screen title={t('Temp notes')} subtitle={data.user.name}>
      <p className="muted small">{t("Deleted {n} days after they're made.", { n: NOTE_DAYS })}</p>
      <ul className="list">
        <li className="add" onClick={newNote}>{t('+ add note')}</li>
        {data.notes.map((n) => (
          <li key={n.id} className={`with-trash${n.done ? ' note-done' : ''}`} onClick={() => setEditing(n)}>
            <div className="list-body">
              <div className="list-main">
                <span className="muted nowrap">{formatDateTime(n.datetime)}{n.done && <span className="done-mark"> · ✓ {t('done')}</span>}</span>
                <span className="muted small nowrap">{leftText(n)}</span>
              </div>
              {n.text && <p className="note-text">{n.text}</p>}
              {n.pictures?.length > 0 && (
                <div className="note-pics">
                  {n.pictures.map((id, i) => (
                    <Picture key={id} id={id} name={n.pictureNames?.[id]} onClick={(e) => {
                      e.stopPropagation()
                      setViewing({ pics: n.pictures.map((id) => ({ id, name: n.pictureNames?.[id] })), at: i })
                    }} />
                  ))}
                </div>
              )}
            </div>
            <TrashButton onDelete={() => removeNote(n)} />
          </li>
        ))}
      </ul>
      {editing && <NoteEditor note={editing} onView={setViewing} onClose={() => setEditing(null)} />}
      {viewing && <Viewer {...viewing} onClose={() => setViewing(null)} />}
    </Screen>
  )
}

/** A note's text and pictures. A new one is stamped with the time it's saved; an edited one keeps its time. */
/** Deletes a note (and its pictures), once confirmed: whether it did. */
async function removeNote(note) {
  if (!confirm(t('Delete this note?'))) return false
  await deleteNote(note)
  return true
}

function NoteEditor({ note, onView, onClose }) {
  const [text, setText] = useState(note.text ?? '')
  const [done, setDone] = useState(!!note.done)
  // A phone's keyboard would cover the Camera and Gallery buttons, often what a note starts with.
  const computer = useComputer()
  // [{id, name}] stored, or [{key, blob, name}] picked here and not saved yet ({key, name, pending} while it's being
  // shrunk). `name`: the picked file's name.
  const [pics, setPics] = useState((note.pictures ?? []).map((id) => ({ id, key: id, name: note.pictureNames?.[id] })))
  // key -> the picture shrunk (a promise): Save doesn't wait for it, the save does.
  const shrinking = useRef(new Map())
  const open = useRef(true)
  useEffect(() => {
    open.current = true
    return () => void (open.current = false)
  }, [])
  const camera = useRef(null)
  const gallery = useRef(null)

  function pick(e) {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    if (!files.length) return
    const picked = files.map((f) => ({ key: makeId(), name: f.name || undefined, pending: true }))
    setPics((p) => [...p, ...picked])
    // One at a time: a few phone photos decoded at once can run the page out of memory.
    let chain = Promise.resolve()
    picked.forEach((p, i) => {
      const shrunk = chain.then(() => shrink(files[i]))
      chain = shrunk.catch(() => {})
      shrinking.current.set(p.key, shrunk)
      shrunk.then(
        (blob) => setPics((ps) => ps.map((q) => (q.key === p.key ? { key: q.key, name: q.name, blob } : q))),
        (err) => {
          setPics((ps) => ps.filter((q) => q.key !== p.key))
          if (open.current) alert(err.message) // closed: the save says so
        },
      )
    })
  }

  // Closes at once: the note is saved (and synced) behind it, once its pictures are shrunk.
  function save() {
    if (!text.trim() && !pics.length) return alert(t('Write something or add a picture.'))
    const at = new Date().toISOString()
    const shrunk = shrinking.current
    onClose()
    ;(async () => {
      const ready = []
      const failed = []
      for (const p of pics) {
        if (!p.pending) ready.push(p)
        else await shrunk.get(p.key).then((blob) => ready.push({ key: p.key, name: p.name, blob }), (e) => failed.push(e.message))
      }
      if (!text.trim() && !ready.length) return alert(failed.join('\n'))
      await saveNote({ ...note, datetime: note.datetime ?? at }, text, done, ready)
      if (failed.length) alert(failed.join('\n'))
    })().catch((e) => alert(t("Couldn't save the note: {error}", { error: e.message })))
  }

  async function remove() {
    if (await removeNote(note)) onClose()
  }

  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h2>{note.id ? t('Note of {when}', { when: formatDateTime(note.datetime) }) : t('New note')}</h2>
        <textarea className="note-input" autoFocus={!note.id && computer} rows={4} value={text} placeholder={t("What it's about…")} onChange={(e) => setText(e.target.value)} />
        {pics.length > 0 && (
          <div className="note-pics">
            {pics.map((p, i) => (
              <span key={p.key} className="note-pic-wrap">
                <Picture id={p.id} blob={p.blob} name={p.name} pending={p.pending} onClick={() => onView({ pics: pics.filter((q) => !q.pending).map((q) => (q.blob ? { blob: q.blob, name: q.name } : { id: q.id, name: q.name })), at: pics.filter((q) => !q.pending).indexOf(p) })} />
                <button className="icon small" onClick={() => setPics(pics.filter((x) => x !== p))} aria-label={t('Remove picture')}>×</button>
              </span>
            ))}
          </div>
        )}
        <div className="row">
          <button className="secondary" onClick={() => camera.current.click()}>📷 {t('Camera')}</button>
          <button className="secondary" onClick={() => gallery.current.click()}>🖼️ {t('Gallery')}</button>
        </div>
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
        <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={pick} />
        <ul className="switch-list">
          <li>
            <label>
              <span><strong>{t('Done')}</strong><small className="muted">{t('Taken care of: logged, or nothing to log. The log-food skill skips it, and marks the notes it logs.')}</small></span>
              <input type="checkbox" role="switch" className="switch" checked={done} onChange={(e) => setDone(e.target.checked)} />
            </label>
          </li>
        </ul>
        <div className="row actions">
          {note.id && <button className="danger" onClick={remove}>{t('Delete')}</button>}
          <button className="secondary" onClick={onClose}>{t('Cancel')}</button>
          <button onClick={save}>{t('Save')}</button>
        </div>
      </div>
    </div>
  )
}
