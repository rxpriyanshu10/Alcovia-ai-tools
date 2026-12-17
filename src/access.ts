import { z } from 'zod'
import type { Data } from './data.ts'

type Code = 'forbidden' | 'not_found' | 'needs_clarification' | 'invalid_request'
export class ToolError extends Error {
  readonly code: Code
  constructor(code: Code, message: string) {
    super(message)
    this.code = code
  }
}

export const identity = z.object({
  caller_id: z.string().min(1),
  role: z.enum(['teen', 'parent', 'coach']),
})
export type Caller = z.infer<typeof identity>

function deny(): never {
  throw new ToolError(
    'forbidden',
    'Access denied. Check the signed-in account and use list_students.',
  )
}

export function authorize(db: Data, { caller_id: id, role }: Caller) {
  const parent = db.parents.find((p) => p.parent_id === id)
  const coach = db.coaches.find((c) => c.coach_id === id)
  const teen = db.students.find((s) => s.student_id === id)
  if (!(role === 'teen' ? teen : role === 'parent' ? parent : coach)) deny()

  const students = db.students.filter((s) => {
    if (role === 'teen') return s === teen
    if (role === 'parent')
      return parent?.student_ids.includes(s.student_id) && s.parent_ids.includes(id)
    return coach?.student_ids.includes(s.student_id) && s.coach_id === id
  })

  function student(studentId: string) {
    return students.find((s) => s.student_id === studentId) ?? deny()
  }

  function session(sessionId: string) {
    const row = db.sessions.find((s) => s.session_id === sessionId) ?? deny()
    student(row.student_id)
    return row
  }

  const faqs = db.faqs.filter((f) => f.audience === 'all' || role === 'coach')
  return { students, student, session, faqs }
}

export type Scope = ReturnType<typeof authorize>
