import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { fold } from '../db'
import { exerciseDbName, exerciseForm, exerciseLabel, fieldsText, formulaProblems, loadExercises, newField, newFormula, removeExercise, saveExercise } from '../exercise'
import { renameRefs } from '../formula'
import { AttributesEditor, Field, Screen, Select, TrashButton, enterSaves, pressable, replace, useListNav } from '../components'
import { t } from '../i18n'

// The user's own exercises (design.md, Exercises screen): name, attributes, fields (name and unit), effort, formulas.
// The reference databases' switched on are listed after them, read-only: ✎ opens a copy to save as the user's own.

/** The exercises whose label holds every word of `query`: the user's own first, then by label. */
export const matches = (list, query) => {
  const words = fold(query ?? '').split(/\s+/).filter(Boolean)
  return list.filter((x) => words.every((w) => fold(exerciseLabel(x)).includes(w)))
    .sort((a, b) => !!a.readOnly - !!b.readOnly || exerciseLabel(a).localeCompare(exerciseLabel(b)))
}

export default function Exercises({ add }) {
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState(null)
  const list = useLiveQuery(async () => (await loadExercises()).list)
  // Opened with ?new (the homescreen's +): straight into a new exercise, once; the flag leaves the URL.
  const added = useRef(false)
  useEffect(() => {
    if (!add || !list || added.current) return
    added.current = true
    setEditing({})
    replace('/exercises')
  }, [add, list])
  if (!list) return null
  return (
    <Screen title={t('Exercises')}>
      <input className="search" type="search" placeholder={t('Search exercises…')} value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul className="list">
        <li className="add" onClick={() => setEditing({})}>{t('+ add new exercise')}</li>
        {matches(list, query).map((x) => (
          <li key={x.id} className="with-trash" onClick={() => setEditing(x)}>
            <div className="list-body">
              <span>{exerciseLabel(x)}</span>
              <span className="muted small">{fieldsText(x)}</span>
            </div>
            {/* A reference database's exercise is read-only: nothing to delete (its slot kept, so the rows line up). */}
            {x.readOnly ? <span className="trash-gap" /> : <TrashButton onDelete={() => removeExercise(x)} />}
          </li>
        ))}
      </ul>
      {editing && <ExerciseEditor exercise={editing.id ? editing : null} onClose={() => setEditing(null)} />}
    </Screen>
  )
}

/**
 * An exercise's sheet: name, attributes, fields, effort, formulas (each checked as typed). `onSaved(id)`: after
 * saving (the set editor picks the new one). Renaming a field renames it in the formulas too. A reference
 * database's exercise (read-only) prefills a new one: saving makes the copy.
 */
export function ExerciseEditor({ exercise, name = '', onClose, onSaved }) {
  const [form, setForm] = useState(() => ({ ...exerciseForm(exercise), ...(!exercise && name && { name }) }))
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }))
  const setField = (i, patch) => setForm((f) => {
    const old = f.fields[i].name.trim()
    const fields = f.fields.map((x, j) => (j === i ? { ...x, ...patch } : x))
    const now = fields[i].name.trim()
    const formulas = 'name' in patch && old && now && old !== now
      ? f.formulas.map((x) => ({ ...x, formula: renameRefs(x.formula, (n) => (fold(n) === fold(old) ? now : null)) }))
      : f.formulas
    return { ...f, fields, formulas }
  })
  const setFormula = (i, patch) => setForm((f) => {
    const old = f.formulas[i].name.trim()
    const formulas = f.formulas.map((x, j) => (j === i ? { ...x, ...patch } : x))
    const now = formulas[i].name.trim()
    return {
      ...f,
      formulas: 'name' in patch && old && now && old !== now
        ? formulas.map((x, j) => (j > i ? { ...x, formula: renameRefs(x.formula, (n) => (fold(n) === fold(old) ? now : null)) } : x))
        : formulas,
    }
  })
  const problems = formulaProblems(form)

  async function save() {
    const r = await saveExercise(exercise, form)
    if (r.alert) return alert(r.alert)
    onSaved?.(r.id)
    onClose()
  }
  async function remove() {
    if (await removeExercise(exercise)) onClose()
  }

  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} onKeyDown={enterSaves(save)}>
        <h2>{exercise && !exercise.readOnly ? t('Edit exercise') : t('New exercise')}</h2>
        {exercise?.readOnly && <p className="muted small">{t('A {db} exercise, read-only: saving makes it an exercise of your own.', { db: exerciseDbName(exercise) })}</p>}
        <Field label={t('Name')}><input value={form.name} autoFocus={!exercise || exercise.readOnly} onChange={(e) => set('name')(e.target.value)} /></Field>
        <Field label={t('Attributes')}><AttributesEditor value={form.attributes} onChange={set('attributes')} /></Field>

        <h3>{t('Fields')}</h3>
        <p className="muted small">{t('What each set records: reps, kg, s…')}</p>
        <div className="nutrients">
          {form.fields.length > 0 && <div className="n-row ex-field n-head"><span>{t('name')}</span><span>{t('unit')}</span><span /></div>}
          {form.fields.map((f, i) => (
            <div className="n-row ex-field" key={f.key}>
              <input value={f.name} placeholder={t('reps')} aria-label={t('Name')} autoCapitalize="none" onChange={(e) => setField(i, { name: e.target.value })} />
              <input value={f.unit} placeholder={t('unit')} aria-label={t('Unit')} autoCapitalize="none" onChange={(e) => setField(i, { unit: e.target.value })} />
              <button className="icon small" onClick={() => set('fields')(form.fields.filter((_, j) => j !== i))} aria-label={t('Remove')}>×</button>
            </div>
          ))}
          <button type="button" className="link" {...pressable(() => set('fields')([...form.fields, newField()]), { focusOnClick: true })}>{t('+ field')}</button>
        </div>

        <Field label={t('Effort')}>
          <Select value={form.effort} onChange={set('effort')} aria-label={t('Effort')} options={[
            { value: '', label: t('none') },
            { value: 'rir', label: t('RIR: reps in reserve') },
            { value: 'rpe', label: t('RPE: 0–10') },
          ]} />
        </Field>

        <h3>{t('Formulas')}</h3>
        <p className="muted small">{t('Worked out for each set: + − * /, parentheses, names in braces: {distance} / {time} * 60. Also {effort} and {bodyweight} (your latest weight).', { effort: `{${t('effort')}}`, bodyweight: `{${t('bodyweight')}}`, distance: '{distance}', time: '{time}' })}</p>
        <ul className="list compact">
          {form.formulas.map((f, i) => (
            <li key={f.key} className="component">
              <div className="n-row ex-field">
                <input value={f.name} placeholder={t('name')} aria-label={t('Name')} autoCapitalize="none" onChange={(e) => setFormula(i, { name: e.target.value })} />
                <input value={f.unit} placeholder={t('unit')} aria-label={t('Unit')} autoCapitalize="none" onChange={(e) => setFormula(i, { unit: e.target.value })} />
                <button className="icon small" onClick={() => set('formulas')(form.formulas.filter((_, j) => j !== i))} aria-label={t('Remove')}>×</button>
              </div>
              <input className="formula" value={f.formula} placeholder="{distance} / {time} * 60" aria-label={t('Formula')} autoCapitalize="none" autoCorrect="off" spellCheck={false}
                onChange={(e) => setFormula(i, { formula: e.target.value })} />
              {problems[i] && <small className="warn">{problems[i]}</small>}
            </li>
          ))}
          <li className="add" {...pressable(() => set('formulas')([...form.formulas, newFormula()]), { focusOnClick: true })}>{t('+ formula')}</li>
        </ul>

        <div className="row actions">
          {exercise && !exercise.readOnly && <button className="danger" onClick={remove}>{t('Delete')}</button>}
          <button className="secondary" onClick={onClose}>{t('Cancel')}</button>
          <button onClick={save}>{t('Save')}</button>
        </div>
      </div>
    </div>
  )
}

/**
 * Search box over the user's exercises; ↑/↓/Enter pick, Esc closes. `onNew(text)`: "+ new exercise", named from
 * what's typed.
 */
export function ExercisePicker({ exercises, value, selected: given, onChange, onNew, autoFocus }) {
  const [query, setQuery] = useState(null) // null = closed
  const inputRef = useRef(null)
  // `selected`: the exercise picked, given when it may not be in the list (its database switched off).
  const selected = given ?? exercises.find((x) => x.id === value)
  const list = matches(exercises, query)
  const nav = useListNav(list.length, (i) => { onChange(list[i].id); inputRef.current.blur() }, () => inputRef.current.blur())
  return (
    <div className="picker">
      <input ref={inputRef} value={query ?? (selected ? exerciseLabel(selected) : '')} placeholder={t('Search exercises…')} autoFocus={autoFocus}
        onFocus={(e) => { setQuery(''); nav.reset(); e.target.select() }} onBlur={() => setQuery(null)}
        onChange={(e) => { setQuery(e.target.value); nav.reset() }} {...nav.inputProps} />
      {onNew && <button type="button" className="link register-food" onMouseDown={(e) => e.preventDefault()}
        onClick={() => onNew((query ?? '').trim())}>{t('+ new exercise')}</button>}
      {query !== null && (
        <ul className="picker-list" ref={nav.listRef}>
          {list.map((x, i) => (
            <li key={x.id} {...nav.itemProps(i)}>{exerciseLabel(x)} <small className="muted">· {fieldsText(x)}</small></li>
          ))}
          {!list.length && <li className="muted">{t('No match')}</li>}
        </ul>
      )}
    </div>
  )
}

