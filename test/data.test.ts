import { expect, it } from 'vitest'
import { load, localDate, unique } from '../src/data.ts'

it('loads isolated snapshots and strips contacts, authors and private notes', () => {
  const db = load()
  expect(db.sessions).toHaveLength(68)
  expect(JSON.stringify(db)).not.toMatch(/phone|email|internal_note|SYSTEM NOTE|logged_by|arguing/)
  db.sessions[0].start = ''
  expect(load().sessions[0].start).toBe('2026-12-22T18:00:00+05:30')
  expect(() =>
    unique(
      [
        { id: 'a', n: 1 },
        { id: 'a', n: 2 },
      ],
      'id',
    ),
  ).toThrow()
})

it('repairs source dates, casing and whitespace without merging names', () => {
  const db = load()
  expect(db.students[10].name).toBe('aarav khanna')
  expect(db.entries[9].student_id).toBe('ST003')
  expect([5, 22, 41].map((i) => db.entries[i].date)).toEqual([
    '2026-12-17',
    '2026-12-07',
    '2026-11-09',
  ])
})

it('uses the fixture instant, including UTC sessions and IST date boundaries', () => {
  const db = load()
  expect(Date.parse(db.sessions[6].start) - db.now).toBe(90 * 60000)
  expect(localDate(Date.parse('2026-12-29T18:30:00Z'))).toBe('2026-12-30')
})
