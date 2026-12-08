import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, getConfig, getCurrentUser } from '../db'
import { WINDOWS, exerciseLabel, formulaProblem, loadExercises, newExTarget, targetOptions, saveExTarget, shownFormula, targetForm, targetStatus } from '../exercise'
import { formatDateTime, toLocalInput } from '../time'
import { DateTimeInput, Field, Screen, Select, TrashButton, enterSaves, pressable, replace } from '../components'
import { t } from '../i18n'

// The exercise tracker's targets (design.md, Exercise targets screen): latest first, each valid from its timestamp
// until the next one's; per exercise, checks over a window of its sets. The active one shows which hold now.

const when = formatDateTime

export default function ExerciseTargets({ add }) {
  const data = useLiveQuery(async () => {
    const user = await getCurrentUser()
    const targets = await db.exTargets.where('userId').equals(user.id).reverse().sortBy('validFrom')
    const config = await getConfig()
    const { list: exercises, byId } = await loadExercises(config)
    const now = new Date().toISOString()
    const active = targets.find((tg) => tg.validFrom <= now)
    const status = active ? await targetStatus(active, config.dayStart) : null
    return { user, targets, exercises, byId, active, status, now }
  })
  const [editing, setEditing] = useState(null)
  const newTarget = () => setEditing(newExTarget(data.user.id, data.targets[0]))
  const added = useRef(false)
  useEffect(() => {
    if (!add || !data || added.current) return
    added.current = true
    newTarget()
    replace('/exercise-targets')
  }, [add, data])

  if (!data) return null
  const { user, targets, exercises, byId, active, status, now } = data
  return (
    <Screen title={t('Exercise targets')} subtitle={user.name}>
      <ul className="list">
        <li className="add" onClick={newTarget}>{t('+ add target')}</li>
        {targets.map((tg, i) => (
          <li key={tg.id} className="with-trash" onClick={() => setEditing(tg)}>
            <div className="list-body">
              <div className="list-main">
                <span>{t('From {when}', { when: when(tg.validFrom) })}</span>
                {tg === active ? <span className="tag ok">{t('active')}</span> : tg.validFrom > now ? <span className="tag">{t('upcoming')}</span> : null}
              </div>
              {i > 0 && <span className="muted">{t('until {when}', { when: when(targets[i - 1].validFrom) })}</span>}
              {tg.exercises.map((b, j) => {
                const ex = byId.get(b.exerciseId)
                return (
                  <div key={j} className="ex-checks">
                    <span>{ex ? exerciseLabel(ex) : t('(deleted exercise)')}</span>
                    {b.checks.map((c, k) => {
                      const met = tg === active ? status?.[j]?.[k] : undefined
                      return (
                        <span key={k} className="small">
                          {met === true && <span className="check-ok">✓ </span>}
                          {met === false && <span className="check-no">✗ </span>}
                          {met === null && <span className="warn">⚠ </span>}
                          <code>{ex ? shownFormula(ex, c.formula) : c.formula}</code>
                          <span className="muted"> · {t(WINDOWS[c.window])}</span>
                        </span>
                      )
                    })}
                  </div>
                )
              })}
            </div>
            <TrashButton onDelete={() => removeTarget(tg)} />
          </li>
        ))}
      </ul>
      {editing && <TargetEditor target={editing} exercises={exercises} byId={byId} onClose={() => setEditing(null)} />}
    </Screen>
  )
}

/** Deletes a target, once confirmed: whether it did. */
async function removeTarget(target) {
  if (!confirm(t('Delete this target?'))) return false
  await db.exTargets.delete(target.id)
  return true
}

const emptyCheck = () => ({ formula: '', window: 'day' })

// `exercises`: those to pick; `byId`: every one (a target's may be in a database switched off since).
function TargetEditor({ target, exercises, byId, onClose }) {
  const [validFrom, setValidFrom] = useState(toLocalInput(new Date(target.validFrom)))
  const all = [...byId.values()]
  const [blocks, setBlocks] = useState(() => targetForm(target, all))
  const setBlock = (i, patch) => setBlocks((bs) => bs.map((b, j) => (j === i ? { ...b, ...patch } : b)))
  const setCheck = (i, k, patch) => setBlocks((bs) => bs.map((b, j) => (j === i ? { ...b, checks: b.checks.map((c, m) => (m === k ? { ...c, ...patch } : c)) } : b)))
  const options = targetOptions(exercises, blocks, byId)

  async function save() {
    const problem = await saveExTarget(target, validFrom, blocks, all)
    if (problem) return alert(problem.alert)
    onClose()
  }
  async function remove() {
    if (await removeTarget(target)) onClose()
  }
  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} onKeyDown={enterSaves(save)}>
        <h2>{target.id ? t('Edit target') : t('New target')}</h2>
        <Field label={t('Valid from')}>
          <DateTimeInput value={validFrom} onChange={setValidFrom} />
        </Field>
        <p className="muted small">{t('Each check is a condition over the exercise\'s sets in its window: sum, mean, min, max of a field (or of an expression per set), count(); + − * /, < <= > >=, && ||. As in sum({reps}) >= 100.', { reps: `{${t('reps')}}` })}</p>
        <ul className="list compact">
          {blocks.map((b, i) => {
            const ex = byId.get(b.exerciseId)
            return (
              <li key={i} className="component">
                <div className="row">
                  <Select value={b.exerciseId ?? ''} onChange={(v) => setBlock(i, { exerciseId: v })} aria-label={t('Exercise')}
                    options={[{ value: '', label: t('Pick an exercise') }, ...options]} />
                  <button className="icon" onClick={() => setBlocks((bs) => bs.filter((_, j) => j !== i))} aria-label={t('Remove')}>×</button>
                </div>
                {b.checks.map((c, k) => {
                  const problem = ex && c.formula.trim() ? formulaProblem(ex, c.formula) : null
                  return (
                    <div key={k} className="ex-check">
                      <div className="row">
                        <input className="formula" value={c.formula} placeholder="sum({reps}) >= 100" aria-label={t('Check')} autoCapitalize="none" autoCorrect="off" spellCheck={false}
                          onChange={(e) => setCheck(i, k, { formula: e.target.value })} />
                        <button className="icon" onClick={() => setBlock(i, { checks: b.checks.filter((_, m) => m !== k) })} aria-label={t('Remove')}>×</button>
                      </div>
                      <div className="segmented" role="radiogroup" aria-label={t('Window')}>
                        {Object.entries(WINDOWS).map(([w, label]) => (
                          <button key={w} type="button" role="radio" aria-checked={c.window === w} className={c.window === w ? 'on' : ''}
                            onClick={() => setCheck(i, k, { window: w })}>{t(label)}</button>
                        ))}
                      </div>
                      {problem && <small className="warn">{problem}</small>}
                    </div>
                  )
                })}
                <button type="button" className="link" {...pressable(() => setBlock(i, { checks: [...b.checks, emptyCheck()] }), { focusOnClick: true })}>{t('+ check')}</button>
              </li>
            )
          })}
          <li className="add" {...pressable(() => setBlocks((bs) => [...bs, { exerciseId: '', checks: [emptyCheck()] }]))}>{t('+ exercise')}</li>
        </ul>
        <div className="row actions">
          {target.id && <button className="danger" onClick={remove}>{t('Delete')}</button>}
          <button className="secondary" onClick={onClose}>{t('Cancel')}</button>
          <button onClick={save}>{t('Save')}</button>
        </div>
      </div>
    </div>
  )
}
