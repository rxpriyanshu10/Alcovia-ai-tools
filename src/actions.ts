import { appendFileSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import { isDeepStrictEqual } from 'node:util'
import { authorize, identity, ToolError, type Caller } from './access.ts'
import { localDate, timestamp, type Data, type Session } from './data.ts'
import { publicSession, winterBreak } from './reads.ts'
import { requiredText, student_id, tool } from './tool.ts'

const moveArgs = z.strictObject({
  session_id: z
    .string()
    .regex(/^S\d{3}$/)
    .describe('Exact ID from list_sessions.'),
  new_datetime: timestamp.describe(
    'Confirmed time with seconds and an offset, e.g. 2026-12-28T17:30:00+05:30 or 2026-12-28T12:00:00Z.',
  ),
})
const escalation = z.strictObject({
  student_id,
  reason: requiredText.describe('Short reason, e.g. mentor_change.'),
  summary: requiredText.describe(
    'Factual summary of the issue and requested outcome for the assigned coach.',
  ),
})
const feedback = z.strictObject({
  student_id,
  text: requiredText.describe('Feedback or complaint in the caller’s words.'),
})
type Event = { timestamp: string } & (
  | { tool: 'reschedule_session'; args: z.infer<typeof moveArgs> }
  | { tool: 'escalate_to_coach'; args: z.infer<typeof escalation> }
  | { tool: 'log_feedback'; args: z.infer<typeof feedback> }
)

const notice = 12 * 60 * 60 * 1000
const end = (s: Session, start: number) => start + s.duration_min * 60000

function checkMove(db: Data, session: Session, start: number) {
  const original = Date.parse(session.start)
  if (session.status !== 'scheduled' || original - db.now < notice) {
    throw new ToolError(
      'invalid_request',
      'Only scheduled sessions with at least 12 hours remaining can move.',
    )
  }
  if (start === original || start - db.now < notice) {
    throw new ToolError('invalid_request', 'Choose a different time at least 12 hours from now.')
  }
  const finish = end(session, start)
  if (winterBreak(start) || winterBreak(finish - 1)) {
    throw new ToolError(
      'invalid_request',
      'No sessions during winter break, 30 December through 3 January IST.',
    )
  }
  for (const other of db.sessions) {
    if (other === session || other.status !== 'scheduled') continue
    if (other.student_id !== session.student_id && other.mentor_id !== session.mentor_id) continue
    const otherStart = Date.parse(other.start)
    if (otherStart < finish && start < end(other, otherStart)) {
      throw new ToolError('invalid_request', 'That time is unavailable. Ask for another time.')
    }
  }
}

export function actions(db: Data, path: string, mode: 'restore' | 'reset' = 'restore') {
  const counts = new Map<string, number>()
  const count = (key: string) => counts.get(key) ?? 0
  const nextId = (prefix: string, key: string) =>
    prefix + '-' + String(count(key) + 1).padStart(4, '0')
  const quotaKey = (id: string, when: string) => id + localDate(Date.parse(when)).slice(0, 7)

  function apply(row: Event) {
    let key: string = row.tool
    if (row.tool === 'reschedule_session') {
      const s = db.sessions.find((s) => s.session_id === row.args.session_id)
      if (!s) throw Error('Unrecognized session in action log')
      s.start = row.args.new_datetime
      key = quotaKey(s.student_id, row.timestamp)
    }
    counts.set(key, count(key) + 1)
  }

  let replaying = true
  let committedBytes = 0

  // No await between validation, append and mutation in this single-process service.
  function record(caller: Caller, row: Event, data: object) {
    if (!replaying) {
      // Do not silently create a new history or append after an incomplete write.
      if (statSync(path).size !== committedBytes) throw Error('Action log size changed')
      const line = JSON.stringify({ ...caller, ...row, data }) + '\n'
      appendFileSync(path, line, { mode: 0o600 })
      committedBytes += Buffer.byteLength(line)
    }
    apply(row)
    return data
  }

  const tools = [
    tool(
      'reschedule_session',
      'Move one scheduled session. Use list_sessions first and confirm the session ID and time with the caller. Ask if ambiguous. Both times require 12 hours’ notice. No overlaps or Dec 30–Jan 3 IST. Three changes per student per IST month. After an uncertain response, recheck the schedule before retrying.',
      moveArgs,
      ({ scope, caller }, args) => {
        const s = scope.session(args.session_id)
        if (scope.student(s.student_id).status !== 'active')
          throw new ToolError('forbidden', 'Programme is paused.')
        if (count(quotaKey(s.student_id, db.timestamp)) >= 3)
          throw new ToolError('invalid_request', 'Monthly reschedule limit reached.')
        checkMove(db, s, Date.parse(args.new_datetime))
        return record(
          caller,
          { tool: 'reschedule_session', timestamp: db.timestamp, args },
          { session: publicSession({ ...s, start: args.new_datetime }) },
        )
      },
    ),
    tool(
      'escalate_to_coach',
      'Create a task for the assigned coach when human follow-up is requested. Confirm the student, reason and summary first. Do not promise a message was sent.',
      escalation,
      ({ scope, caller }, args) => {
        const { student_id, coach_id } = scope.student(args.student_id)
        if (
          !db.coaches.some((c) => c.coach_id === coach_id && c.student_ids.includes(student_id))
        ) {
          throw new ToolError('needs_clarification', 'Coach assignment needs verification.')
        }
        const task = {
          task_id: nextId('T', 'escalate_to_coach'),
          student_id,
          coach_id,
          reason: args.reason,
        }
        return record(
          caller,
          { tool: 'escalate_to_coach', timestamp: db.timestamp, args },
          { task },
        )
      },
    ),
    tool(
      'log_feedback',
      'Record feedback or a complaint for one confirmed student. This creates a record only. For requested follow-up use escalate_to_coach separately with permission.',
      feedback,
      ({ scope, caller }, args) => {
        const { student_id } = scope.student(args.student_id)
        const feedback = { feedback_id: nextId('FB', 'log_feedback'), student_id }
        return record(caller, { tool: 'log_feedback', timestamp: db.timestamp, args }, { feedback })
      },
    ),
  ]

  // Re-run authorization, policy and input checks without appending a second time.
  // Discard this snapshot on any discrepancy, without printing private log contents.
  // On reset, finish building the replacement tools before clearing the old log.
  if (mode === 'reset') {
    writeFileSync(path, '', { mode: 0o600 })
    replaying = false
    return tools
  }
  appendFileSync(path, '', { mode: 0o600 })
  const log = readFileSync(path, 'utf8')
  committedBytes = Buffer.byteLength(log)
  if (log && !log.endsWith('\n')) throw Error('Incomplete action log')
  for (const [index, line] of log.split('\n').entries()) {
    if (!line) continue
    try {
      const row = JSON.parse(line)
      const caller = identity.parse(row)
      const scope = authorize(db, caller)
      const action = tools.find((t) => t.definition.name === row.tool)
      if (!action || row.timestamp !== db.timestamp) throw Error()
      const data = action.invoke({ db, scope, caller }, row.args)
      if (!isDeepStrictEqual(data, row.data)) throw Error()
    } catch {
      throw Error('Invalid action log at line ' + (index + 1))
    }
  }
  replaying = false
  return tools
}
