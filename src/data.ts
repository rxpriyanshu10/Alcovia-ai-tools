import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'

const zone = 'Asia/Kolkata'
const calendar = new Intl.DateTimeFormat('sv-SE', { timeZone: zone })
export const localDate = (instant: number) => calendar.format(instant)
export const timestamp = z.iso
  .datetime({ offset: true })
  .refine((s) => Number.isFinite(Date.parse(s)))
const str = z.string().min(1)
const date = z.iso.date()
const student_id = z.string().regex(/^ST\d{3}$/)
const student = z.object({
  student_id,
  name: z.string().trim().min(1),
  grade: z.int(),
  coach_id: str,
  parent_ids: str.array(),
  status: z.enum(['active', 'paused']),
})
const session = z.object({
  session_id: str,
  student_id,
  mentor_id: str,
  mentor_name: str,
  type: str,
  start: timestamp,
  duration_min: z.int().positive(),
  status: z.enum(['scheduled', 'cancelled', 'completed']),
  summary_for_family: z.string().nullable(),
})
const entry = z.object({
  log_id: str,
  student_id: z.string().toUpperCase().pipe(student_id),
  text: str,
  date: z
    .string()
    .transform((s) => s.replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, '$3-$2-$1'))
    .pipe(date),
})
const roadmap = z.object({
  student_id,
  updated_at: date,
  goals: z.array(
    z.object({
      goal_id: str,
      title: str,
      milestones: z.array(
        z.object({
          milestone_id: z.string().regex(/^ST\d{3}-G\d+-M\d+$/),
          title: str,
          due_date: date,
          status: z.enum(['done', 'in_progress', 'not_started']),
        }),
      ),
    }),
  ),
})
const faq = z.object({
  faq_id: str,
  question: str,
  answer: str,
  updated_at: date,
  audience: z.enum(['all', 'internal']),
})

function read<T>(name: string, schema: z.ZodType<T>): T {
  const file = new URL('../data/' + name + '.json', import.meta.url)
  return schema.parse(JSON.parse(readFileSync(file, 'utf8')))
}

export function unique<T extends object>(rows: T[], key: keyof T) {
  const index = new Map<T[keyof T], T>()
  for (const row of rows) {
    const previous = index.get(row[key])
    if (previous && !isDeepStrictEqual(previous, row)) throw Error('Conflicting ' + String(key))
    index.set(row[key], row)
  }
  return [...index.values()]
}

// Zod objects discard all unlisted fields before records enter the tool layer.
export function load() {
  const meta = read('meta', z.object({ now: timestamp, timezone: z.literal(zone) }))
  return {
    now: Date.parse(meta.now),
    timestamp: meta.now,
    students: unique(read('students', student.array()), 'student_id'),
    parents: unique(
      read('parents', z.array(z.object({ parent_id: str, student_ids: student_id.array() }))),
      'parent_id',
    ),
    coaches: unique(
      read('coaches', z.array(z.object({ coach_id: str, student_ids: student_id.array() }))),
      'coach_id',
    ),
    sessions: unique(read('sessions', session.array()), 'session_id'),
    entries: unique(read('progress_logs', entry.array()), 'log_id'),
    roadmaps: unique(read('roadmaps', roadmap.array()), 'student_id'),
    faqs: unique(read('faqs', faq.array()), 'faq_id'),
  }
}

export type Data = ReturnType<typeof load>
export type Session = z.infer<typeof session>
