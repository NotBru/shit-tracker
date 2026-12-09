import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, getCurrentUser } from '../db'
import { loadSessions, removeSession, saveSession, sessionEffortText, sessionForm, sessionName, sessionTimes, sessionToOpen } from '../exercise'
import { DateTimeInput, Field, Screen, TrashButton, enterSaves, replace } from '../components'
import { plural, t } from '../i18n'

// The exercise tracker's sessions (design.md, Sessions screen): newest first, each with its times and how many sets
// it holds, and its effort and load. "+ add session" (and the homescreen's + → Sessions): a new one from now, or the
// running one, ending now (the cursor on its effort).

export default function Sessions({ add }) {
  const data = useLiveQuery(async () => {
    const user = await getCurrentUser()
    const sessions = await loadSessions(user.id)
    const sets = await db.sets.where('[userId+datetime]').between([user.id, ''], [user.id, '￿']).toArray()
    const count = (x) => sets.filter((s) => s.datetime >= x.start && (!x.end || s.datetime < x.end)).length
    return { user, sessions: sessions.map((x) => ({ session: x, sets: count(x) })) }
  })
  const [editing, setEditing] = useState(null)
  const openNew = async () => setEditing(await sessionToOpen(data.user.id))
  const added = useRef(false)
  useEffect(() => {
    if (!add || !data || added.current) return
    added.current = true
    openNew()
    replace('/sessions')
  }, [add, data])

  if (!data) return null
  return (
    <Screen title={t('Sessions')} subtitle={data.user.name}>
      <ul className="list">
        <li className="add" onClick={openNew}>{t('+ add session')}</li>
        {data.sessions.map(({ session, sets }) => (
          <li key={session.id} className="with-trash" onClick={() => setEditing(session)}>
            <div className="list-body">
              <div className="list-main">
                <span>{sessionName(session)}</span>
                {!session.end && <span className="tag ok">{t('running')}</span>}
              </div>
              <span className="muted small">{[sessionTimes(session), plural(sets, '{n} set', '{n} sets'), sessionEffortText(session)].filter(Boolean).join(' · ')}</span>
            </div>
            <TrashButton onDelete={() => removeSession(session)} />
          </li>
        ))}
      </ul>
      {editing && <SessionEditor session={editing} onClose={() => setEditing(null)} />}
    </Screen>
  )
}

/** A session: name, start, end (blank: running, "TBD"), effort (session RPE 0–10, optional). */
export function SessionEditor({ session, onClose }) {
  const [form, setForm] = useState(() => sessionForm(session))
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }))
  async function save() {
    const problem = await saveSession(session, form)
    if (problem) return alert(problem.alert)
    onClose()
  }
  async function remove() {
    if (await removeSession(session)) onClose()
  }
  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} onKeyDown={enterSaves(save)}>
        <h2>{session.id ? t('Edit session') : t('New session')}</h2>
        <Field label={t('Name')}><input value={form.name} autoFocus={!session.id} placeholder={t('Push day, legs…')} onChange={(e) => set('name')(e.target.value)} /></Field>
        <Field label={t('Start time')}><DateTimeInput value={form.start} onChange={set('start')} /></Field>
        <Field label={t('End time')}><DateTimeInput value={form.end} onChange={set('end')} blank={t('TBD')} /></Field>
        <Field label={t('Effort (RPE 0–10)')}>
          <input value={form.effort} inputMode="decimal" autoFocus={!!session.ending} placeholder={t('how hard it was')} onChange={(e) => set('effort')(e.target.value)} />
        </Field>
        <div className="row actions">
          {session.id && <button className="danger" onClick={remove}>{t('Delete')}</button>}
          <button className="secondary" onClick={onClose}>{t('Cancel')}</button>
          <button onClick={save}>{t('Save')}</button>
        </div>
      </div>
    </div>
  )
}
