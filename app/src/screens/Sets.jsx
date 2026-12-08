import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, getConfig, getCurrentUser } from '../db'
import { addDays, dayBounds, prettyDay, toLocalInput, today } from '../time'
import { autoDelta, exerciseLabel, loadExercises, loadWeighIns, readSet, resultText, saveSet, setRows, setText, setTexts, setValues, withDefaults } from '../exercise'
import { Chevron, DateTimeInput, DeltaInput, Field, Screen, TrashButton, enterSaves, replace, useToday } from '../components'
import { ExerciseEditor, ExercisePicker } from './Exercises'
import { t } from '../i18n'

// A day's sets, newest first (design.md, Sets screen): like the consumptions screen. Each row's ↻+ starts a new set
// of the same, now, with its values, to edit.

/** ↻+: a plus inside a looping arrow. */
function AgainIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" className="chevron">
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4v4h-4M12 9v6M9 12h6" />
    </svg>
  )
}

export default function Sets({ day: dayParam, add, exercise: exerciseParam }) {
  const dateRef = useRef(null)
  const todayDay = useToday()
  const [editing, setEditing] = useState(null)
  const data = useLiveQuery(async () => {
    const config = await getConfig()
    const day = dayParam || todayDay || today(config.dayStart)
    const [start, end] = dayBounds(day, config.dayStart)
    const user = await getCurrentUser()
    const sets = await db.sets.where('[userId+datetime]').between([user.id, start.toISOString()], [user.id, end.toISOString()], true, false)
      .reverse().toArray()
    const { list: exercises, byId } = await loadExercises(config)
    return { day, config, user, sets, exercises, byId, weighIns: await loadWeighIns(user.id) }
  }, [dayParam, todayDay])

  // A new set: now if the day shown is today, else that day at noon (as consumptions).
  const newSet = (from) => {
    const now = new Date()
    const datetime = data.day === today(data.config.dayStart) ? now : new Date(`${data.day}T12:00`)
    return { userId: data.user.id, datetime: datetime.toISOString(), exerciseId: from?.exerciseId ?? exerciseParam ?? null, values: structuredClone(from?.values ?? {}) }
  }
  // Opened with ?new (the homescreen's +): straight into a new set, once; the flag leaves the URL.
  const added = useRef(false)
  useEffect(() => {
    if (!add || !data || added.current) return
    added.current = true
    setEditing(newSet())
    replace(`/sets${dayParam ? `?day=${dayParam}` : ''}`)
  }, [add, data])

  if (!data) return null
  const { day, sets, exercises, byId, weighIns } = data
  const setDay = (d) => replace(`/sets?day=${d}`)

  return (
    <Screen title={t('Sets')} subtitle={data.user.name} right={<button className="icon" onClick={() => (dateRef.current.showPicker ? dateRef.current.showPicker() : dateRef.current.focus())} aria-label={t('Pick day')}>📅</button>}>
      <div className="day-nav">
        <button className="icon" onClick={() => setDay(addDays(day, -1))} aria-label={t('Previous day')}><Chevron /></button>
        <span>{prettyDay(day)}</span>
        <button className="icon" onClick={() => setDay(addDays(day, 1))} aria-label={t('Next day')}><Chevron dir="right" /></button>
        <input ref={dateRef} type="date" className="hidden-date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
      </div>
      <ul className="list">
        <li className="add" onClick={() => setEditing(newSet())}>{t('+ add set')}</li>
        {sets.map((s) => {
          const ex = byId.get(s.exerciseId)
          const text = setText(ex, s, setValues(ex, s, weighIns))
          return (
            <li key={s.id} className="with-trash" onClick={() => setEditing(s)}>
              <div className="list-body">
                <div className="list-main">
                  <span>{ex ? exerciseLabel(ex) : t('(deleted exercise)')}</span>
                  <span className="muted nowrap">{toLocalInput(new Date(s.datetime)).slice(11)}</span>
                </div>
                <span>{text.main}</span>
                {text.formulas && <span className="muted small">{text.formulas}</span>}
              </div>
              <button className="icon trash" aria-label={t('Again')} title={t('Again: a new set like this one, now')}
                onClick={(e) => { e.stopPropagation(); setEditing({ ...newSet(s), datetime: new Date().toISOString() }) }}><AgainIcon /></button>
              <TrashButton onDelete={() => removeSet(s)} />
            </li>
          )
        })}
      </ul>
      {editing && <SetEditor set={editing} exercises={exercises} byId={byId} weighIns={weighIns} onClose={() => setEditing(null)} />}
    </Screen>
  )
}

/** Deletes a set, once confirmed: whether it did. */
async function removeSet(set) {
  if (!confirm(t('Delete this set?'))) return false
  await db.sets.delete(set.id)
  return true
}

/** The newest set of an exercise (its values hint the new set's). */
const lastSetOf = (exerciseId) => (exerciseId ? db.sets.where('exerciseId').equals(exerciseId).reverse().sortBy('datetime').then((l) => l[0] ?? null) : null)

function SetEditor({ set, exercises, byId, weighIns, onClose }) {
  const [datetime, setDatetime] = useState(toLocalInput(new Date(set.datetime)))
  const [exerciseId, setExerciseId] = useState(set.exerciseId)
  const [texts, setTextsState] = useState(() => setTexts(set))
  const [creating, setCreating] = useState(null) // the new exercise's name, while its sheet is open
  // Looked up among all (an old set's exercise may be in a database switched off since); a new one isn't in byId yet.
  const exercise = byId.get(exerciseId) ?? exercises.find((x) => x.id === exerciseId) ?? null
  const shown = withDefaults(exercise, texts)
  const last = useLiveQuery(() => lastSetOf(exerciseId), [exerciseId])
  const put = (key, part) => (v) => setTextsState((x) => ({ ...x, [key]: { ...x[key], [part]: v } }))

  // What the formulas give for what's typed so far.
  let preview = null
  if (exercise?.formulas.length) {
    try {
      const values = setValues(exercise, { values: readSet(exercise, texts), datetime: new Date(datetime).toISOString() }, weighIns)
      preview = exercise.formulas.map((f) => [f, values[f.key]])
    } catch { /* not numbers yet */ }
  }

  async function save() {
    const problem = await saveSet(set, { exercise, texts, datetime })
    if (problem) return alert(problem.alert)
    onClose()
  }
  async function remove() {
    if (await removeSet(set)) onClose()
  }
  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} onKeyDown={enterSaves(save)}>
        <h2>{set.id ? t('Edit set') : t('New set')}</h2>
        <Field label={t('Date and time')}>
          <DateTimeInput value={datetime} onChange={setDatetime} />
        </Field>
        <Field label={t('Exercise')}>
          <ExercisePicker exercises={exercises} value={exerciseId} selected={exercise} onChange={setExerciseId} onNew={setCreating} autoFocus={!set.exerciseId} />
        </Field>
        {exercise && (
          <div className="nutrients">
            <div className="n-row n-head"><span /><span>{t('value')}</span><span>± Δ</span></div>
            {setRows(exercise).map((r) => {
              const value = shown[r.key]?.value ?? ''
              const auto = autoDelta(value, r)
              return (
                <div className="n-row" key={r.key}>
                  <span>
                    {r.label} <small className="muted">{r.unit}</small>
                    {r.hint && <small className="muted body-hint">{r.hint}</small>}
                  </span>
                  <input inputMode="decimal" value={value} aria-label={r.label} placeholder={last?.values?.[r.key]?.text ?? ''}
                    onChange={(e) => put(r.key, 'value')(e.target.value)} />
                  <DeltaInput value={texts[r.key]?.delta ?? ''} auto={value.trim() ? auto : NaN} onChange={put(r.key, 'delta')} />
                </div>
              )
            })}
          </div>
        )}
        {preview && (
          <p className="small">
            {preview.map(([f, v], i) => (
              <span key={f.key}>{i > 0 && ' · '}<span className="muted">{f.name}</span> {v ? `${resultText(v)} ${f.unit}` : '–'}</span>
            ))}
          </p>
        )}
        <div className="row actions">
          {set.id && <button className="danger" onClick={remove}>{t('Delete')}</button>}
          <button className="secondary" onClick={onClose}>{t('Cancel')}</button>
          <button onClick={save}>{t('Save')}</button>
        </div>
      </div>
      {/* Its clicks stay its own: one bubbling up to this sheet's backdrop would close the set too. */}
      {creating != null && <div onClick={(e) => e.stopPropagation()}><ExerciseEditor exercise={null} name={creating} onSaved={setExerciseId} onClose={() => setCreating(null)} /></div>}
    </div>
  )
}
