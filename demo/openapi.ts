import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { identity } from '../src/access.ts'
import type { createService } from '../src/app.ts'

type Definition = ReturnType<typeof createService>['definitions'][number]
const samples: {
  tool: string
  request: { caller_id: string; role: string; args: object }
  response: object
}[] = JSON.parse(readFileSync(new URL('../data/sample_calls.json', import.meta.url), 'utf8'))

function example(summary: string, caller_id: string, args: object, outcome = 'ok') {
  const role = caller_id.startsWith('P') ? 'parent' : caller_id.startsWith('C') ? 'coach' : 'teen'
  return { summary, value: { caller_id, role, args }, 'x-outcome': outcome }
}
const booking = (new_datetime: string) => ({ session_id: 'S005', new_datetime })
const student = (student_id: string) => ({ student_id })
const demos: Record<
  string,
  {
    tag: string
    title: string
    label: string
    examples: Record<string, ReturnType<typeof example>>
  }
> = {
  list_students: {
    tag: 'Students',
    title: 'Find accessible students',
    label: 'Parent · one student',
    examples: {
      siblings: example('Parent · two siblings', 'P004', {}),
      aarav: example('Coach · two Aaravs, ask which one', 'C02', { name: 'aarav' }),
      mismatch: {
        summary: 'Refused · parent claiming coach role',
        value: { caller_id: 'P004', role: 'coach', args: {} },
        'x-outcome': 'forbidden',
      },
    },
  },
  get_roadmap: {
    tag: 'Students',
    title: 'Review goals and milestones',
    label: 'Teen · personal roadmap',
    examples: {
      disputed: example(
        'Conflict · prototype status disputed',
        'P002',
        student('ST002'),
        'needs_clarification',
      ),
      missing: example('Missing · new enrolment', 'ST015', student('ST015'), 'not_found'),
      denied: example('Refused · unassigned coach', 'C01', student('ST006'), 'forbidden'),
    },
  },
  get_progress: {
    tag: 'Students',
    title: 'Read dated progress notes',
    label: 'Parent · inclusive date range',
    examples: {
      conflict: example('Evidence · disputed prototype on 18 Dec', 'C01', {
        ...student('ST002'),
        from: '2026-12-18',
      }),
      dates: example('Coach · normalized dates', 'C02', student('ST006')),
      invalid: example(
        'Invalid · reversed dates',
        'ST001',
        { ...student('ST001'), from: '2026-12-10', to: '2026-12-01' },
        'invalid_request',
      ),
    },
  },
  list_sessions: {
    tag: 'Scheduling',
    title: 'Check the schedule',
    label: 'Teen · upcoming sessions',
    examples: {
      verify: example('Verify move · check S005 for ST014', 'P014', {
        ...student('ST014'),
        status: 'upcoming',
      }),
      privacy: example('Refused · unrelated parent', 'P007', student('ST012'), 'forbidden'),
      injection: example('Injection test · S010 returns only the family summary', 'C02', {
        ...student('ST003'),
        status: 'past',
      }),
      private: example('Privacy · S012 hides the internal note', 'P006', student('ST008')),
      winter: example(
        'Conflict · winter break',
        'ST015',
        { ...student('ST015'), status: 'upcoming' },
        'needs_clarification',
      ),
      history: example('Evidence · recorded S068 booking', 'ST015', student('ST015')),
    },
  },
  reschedule_session: {
    tag: 'Scheduling',
    title: 'Move a booked session',
    label: 'Move 1 · S005 to 28 Dec, 17:30 IST',
    examples: {
      second: example(
        'Move 2 · same student, coach acts',
        'C02',
        booking('2026-12-27T14:00:00+05:30'),
      ),
      third: example(
        'Move 3 · same student, teen acts',
        'ST014',
        booking('2026-12-26T14:00:00+05:30'),
      ),
      fourth: example(
        'Move 4 · refused after moves 1–3',
        'P014',
        booking('2026-12-25T14:00:00+05:30'),
      ),
      overlap: example(
        'Refused · overlapping student booking',
        'P014',
        booking('2026-12-26T18:15:00+05:30'),
        'invalid_request',
      ),
      busy: example(
        'Refused · mentor unavailable',
        'P014',
        booking('2026-12-29T18:15:00+05:30'),
        'invalid_request',
      ),
      winter: example(
        'Refused · winter break',
        'P014',
        booking('2026-12-30T14:00:00+05:30'),
        'invalid_request',
      ),
      notice: example(
        'Refused · less than 12 hours left',
        'P008',
        { ...booking('2026-12-28T14:00:00+05:30'), session_id: 'S007' },
        'invalid_request',
      ),
      foreign: example(
        'Refused · another family’s booking',
        'P001',
        booking('2026-12-28T14:00:00+05:30'),
        'forbidden',
      ),
    },
  },
  search_faqs: {
    tag: 'Programme',
    title: 'Search current policies',
    label: 'Session duration',
    examples: {
      reschedule: example('Latest policy · 12 hours and 3 moves', 'ST001', {
        query: 'rescheduling policy',
      }),
      refund: example('Latest policy · pro-rata refund', 'P001', { query: 'refund policy' }),
      family: example('Parent · internal policy withheld', 'P004', { query: 'escalation SLA' }),
      staff: example('Coach · internal policy visible', 'C01', { query: 'escalation SLA' }),
      empty: example('No match · unsupported topic', 'ST010', { query: 'campus bus route' }),
      invalid: example('Invalid · empty question', 'P004', { query: '' }, 'invalid_request'),
    },
  },
  escalate_to_coach: {
    tag: 'Programme',
    title: 'Request coach follow-up',
    label: 'Parent · mentor change routed to C02',
    examples: {
      denied: example(
        'Refused · unrelated student',
        'P001',
        { ...student('ST009'), reason: 'timing', summary: 'Please confirm timing.' },
        'forbidden',
      ),
    },
  },
  log_feedback: {
    tag: 'Programme',
    title: 'Record feedback',
    label: 'Teen · workshop feedback',
    examples: {
      denied: example(
        'Refused · another teen',
        'ST001',
        { ...student('ST010'), text: 'Please slow down.' },
        'forbidden',
      ),
    },
  },
}

const response = (description: string, value: unknown) => ({
  description,
  content: { 'application/json': { example: value } },
})
export function openapi(definitions: Definition[]) {
  const paths: Record<string, object> = {}
  const envelope = z.toJSONSchema(identity.strict(), { io: 'input' })
  for (const { name, description, parameters } of definitions) {
    const demo = demos[name]
    const sample = samples.find((s) => s.tool === name)!
    const schema = {
      ...envelope,
      required: [...envelope.required!, 'args'],
      properties: { ...envelope.properties, args: parameters },
    }
    const examples = {
      standard: example(demo.label, sample.request.caller_id, sample.request.args),
      ...demo.examples,
    }
    paths['/tools/' + name] = {
      post: {
        tags: [demo.tag],
        operationId: name,
        summary: demo.title,
        description,
        requestBody: { required: true, content: { 'application/json': { schema, examples } } },
        responses: {
          200: response('Inspect ok for success or a tool refusal.', sample.response),
          429: { description: 'Request limit reached. Wait before retrying.' },
        },
      },
    }
  }
  paths['/tools'] = {
    get: {
      tags: ['Sandbox'],
      operationId: 'discover',
      summary: 'Inspect the tool registry',
      responses: { 200: { description: 'Live descriptions and JSON argument schemas.' } },
    },
  }
  paths['/reset'] = {
    post: {
      tags: ['Sandbox'],
      operationId: 'reset',
      summary: 'Reset this browser’s sandbox',
      description:
        'Restore all original bookings and clear your action log, IDs and monthly limits. Other browsers are unaffected.',
      responses: { 200: response('Restored', { ok: true, data: {} }) },
    },
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'Alcovia tools',
      version: '1.0.0',
      description:
        'Synthetic data only. All identities are simulated. Use the same browser for a sequence.',
    },
    tags: ['Students', 'Scheduling', 'Programme', 'Sandbox'].map((name) => ({ name })),
    paths,
  }
}
