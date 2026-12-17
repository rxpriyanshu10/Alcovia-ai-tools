import { afterAll, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import { createApp } from '../src/app.ts'
import { load } from '../src/data.ts'

const dir = mkdtempSync(join(tmpdir(), 'privacy-'))
const path = join(dir, 'actions_log.jsonl')
const app = createApp(path)
afterAll(() => rmSync(dir, { recursive: true, force: true }))
const db = load()
const people = [
  ...db.students.map((s) => ({ caller_id: s.student_id, role: 'teen', allowed: [s.student_id] })),
  ...db.parents.map((p) => ({ caller_id: p.parent_id, role: 'parent', allowed: p.student_ids })),
  ...db.coaches.map((c) => ({ caller_id: c.coach_id, role: 'coach', allowed: c.student_ids })),
]

it.each(people)('protects every HTTP tool for $caller_id', async ({ allowed, ...caller }) => {
  const call = (tool: string, args: object) =>
    request(app)
      .post('/tools/' + tool)
      .send({ ...caller, args })
      .then((r) => r.body)
  const list = await call('list_students', {})
  expect(list.data.students.map((s: { student_id: string }) => s.student_id)).toEqual(allowed)
  expect(JSON.stringify(list)).not.toMatch(/phone|email|parent_ids|joined_on/)
  const faq = await call('search_faqs', { query: 'escalation SLA' })
  expect(faq.data.results.length).toBe(caller.role === 'coach' ? 1 : 0)

  const foreign = db.sessions.find(
    (s) => !allowed.includes(s.student_id) && s.status === 'scheduled',
  )!
  const denied = { ok: false, error: { code: 'forbidden', message: expect.any(String) } }
  for (const student_id of [foreign.student_id, 'ST999']) {
    for (const tool of ['list_sessions', 'get_progress', 'get_roadmap']) {
      expect(await call(tool, { student_id })).toEqual(denied)
    }
    expect(await call('log_feedback', { student_id, text: 'Complaint' })).toEqual(denied)
    expect(
      await call('escalate_to_coach', {
        student_id,
        reason: 'schedule',
        summary: 'Request a change',
      }),
    ).toEqual(denied)
  }
  for (const session_id of [foreign.session_id, 'S999']) {
    expect(
      await call('reschedule_session', { session_id, new_datetime: '2027-01-10T17:00:00Z' }),
    ).toEqual(denied)
  }
  expect(readFileSync(path, 'utf8')).toBe('')
})
