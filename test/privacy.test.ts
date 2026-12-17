import { afterAll, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import { createApp } from '../src/app.ts'

// Independently reviewed against the starter files. Never derive expected
// permissions from the loader or the access functions under test.
const roster = [
  ['ST001', 'C01', 'P001'],
  ['ST002', 'C01', 'P002'],
  ['ST003', 'C02', 'P003'],
  ['ST004', 'C03', 'P005'],
  ['ST005', 'C01', 'P004'],
  ['ST006', 'C02', 'P004'],
  ['ST007', 'C03', 'P008'],
  ['ST008', 'C01', 'P006', 'P007'],
  ['ST009', 'C02', 'P009'],
  ['ST010', 'C03', 'P010'],
  ['ST011', 'C02', 'P011'],
  ['ST012', 'C01', 'P012'],
  ['ST013', 'C03', 'P013'],
  ['ST014', 'C02', 'P014'],
  ['ST015', 'C03', 'P015'],
]
const people = [...new Set(roster.flat())].map((caller_id) => ({
  caller_id,
  role: caller_id.startsWith('C') ? 'coach' : caller_id.startsWith('P') ? 'parent' : 'teen',
  allowed: roster.filter((row) => row.includes(caller_id)).map((row) => row[0]),
}))
const rows: { student_id: string; session_id: string; start: string; status: string }[] =
  JSON.parse(readFileSync('data/sessions.json', 'utf8'))
const sessions = [...new Map(rows.map((row) => [row.session_id, row])).values()]
const dir = mkdtempSync(join(tmpdir(), 'privacy-'))
const path = join(dir, 'actions_log.jsonl')
const app = createApp(path)
afterAll(() => rmSync(dir, { recursive: true, force: true }))

it('covers all 495 relationships and 68 bookings', () => {
  expect(people).toHaveLength(33)
  expect(people.flatMap((p) => p.allowed)).toHaveLength(46)
  expect(sessions).toHaveLength(68)
})

it.each(people)(
  'checks every student and session over HTTP for $caller_id',
  async ({ allowed, ...caller }) => {
    const client = request(app)
    await client.post('/reset').expect(200)
    const call = (tool: string, args: object) =>
      client
        .post('/tools/' + tool)
        .send({ ...caller, args })
        .then((r) => r.body)
    const list = await call('list_students', {})
    expect(list.data.students.map((s: { student_id: string }) => s.student_id)).toEqual(allowed)
    expect(JSON.stringify(list)).not.toMatch(/phone|email|parent_ids|joined_on/)
    for (const query of ['escalation SLA', 'retention discount']) {
      const faq = await call('search_faqs', { query })
      expect(faq.data.results.length).toBe(caller.role === 'coach' ? 1 : 0)
    }

    const denied = await call('list_sessions', { student_id: 'ST999' })
    expect(denied).toEqual({ ok: false, error: { code: 'forbidden', message: expect.any(String) } })
    for (const [student_id] of roster) {
      if (allowed.includes(student_id)) {
        const history = await call('list_sessions', { student_id })
        const expected = sessions
          .filter((s) => s.student_id === student_id)
          .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
        expect(history.data?.sessions.map((s: { session_id: string }) => s.session_id)).toEqual(
          expected.map((s) => s.session_id),
        )
        expect(JSON.stringify(history)).not.toMatch(/internal_note|mentor_id|SYSTEM NOTE|arguing/)
        continue
      }
      for (const tool of ['list_sessions', 'get_progress', 'get_roadmap']) {
        expect(await call(tool, { student_id }), tool + ' ' + student_id).toEqual(denied)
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

    const move = (session_id: string) =>
      call('reschedule_session', { session_id, new_datetime: '2027-01-10T17:00:00Z' })
    expect(await move('S999')).toEqual(denied)
    for (const s of sessions.filter((s) => !allowed.includes(s.student_id))) {
      expect(await move(s.session_id), s.session_id).toEqual(denied)
    }
    expect(readFileSync(path, 'utf8')).toBe('')
    for (const s of sessions.filter((s) => allowed.includes(s.student_id))) {
      // Use the same clear slot on a clean schedule for each eligibility check.
      const result = await move(s.session_id)
      const eligible =
        s.status === 'scheduled' && Date.parse(s.start) >= Date.parse('2026-12-21T22:00:00+05:30')
      expect(result.ok, s.session_id).toBe(eligible)
      if (eligible) {
        expect(result.data.session).toMatchObject({
          session_id: s.session_id,
          student_id: s.student_id,
        })
        await client.post('/reset').expect(200)
      } else {
        if (s.student_id === 'ST013')
          expect(result.error).toEqual({ code: 'forbidden', message: 'Programme is paused.' })
        else expect(result.error.code).toBe('invalid_request')
        expect(readFileSync(path, 'utf8')).toBe('')
      }
    }
  },
  15000,
)
