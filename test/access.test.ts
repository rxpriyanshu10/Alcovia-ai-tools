import { expect, it } from 'vitest'
import { load } from '../src/data.ts'
import { authorize } from '../src/access.ts'

const db = load()
const roles = ['teen', 'parent', 'coach'] as const
const callers = [
  ...db.students.map((s) => ({ caller_id: s.student_id, role: roles[0], ids: [s.student_id] })),
  ...db.parents.map((p) => ({ caller_id: p.parent_id, role: roles[1], ids: p.student_ids })),
  ...db.coaches.map((c) => ({ caller_id: c.coach_id, role: roles[2], ids: c.student_ids })),
]

it.each(callers)(
  '$caller_id sees precisely their students, sessions and FAQ audience',
  (caller) => {
    const scope = authorize(db, caller)
    expect(scope.students.map((s) => s.student_id)).toEqual(caller.ids)
    expect(scope.faqs).toEqual(
      db.faqs.filter((f) => caller.role === 'coach' || f.audience === 'all'),
    )
    for (const s of db.students) {
      if (caller.ids.includes(s.student_id)) expect(scope.student(s.student_id)).toBe(s)
      else expect(() => scope.student(s.student_id)).toThrow('Access denied')
    }
    for (const s of db.sessions) {
      if (caller.ids.includes(s.student_id)) expect(scope.session(s.session_id)).toBe(s)
      else expect(() => scope.session(s.session_id)).toThrow('Access denied')
    }
    for (const role of roles) {
      if (role !== caller.role)
        expect(() => authorize(db, { ...caller, role })).toThrow('Access denied')
    }
  },
)

it('rejects unknown callers and inconsistent relationships in either direction', () => {
  for (const role of roles) expect(() => authorize(db, { caller_id: 'unknown', role })).toThrow()
  const copy = load()
  copy.students[0].parent_ids = ['P002']
  copy.students[0].coach_id = 'C02'
  for (const caller of callers.filter((c) =>
    ['P001', 'P002', 'C01', 'C02'].includes(c.caller_id),
  )) {
    expect(() => authorize(copy, caller).student('ST001')).toThrow('Access denied')
  }
})
