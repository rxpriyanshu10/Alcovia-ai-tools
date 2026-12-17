import type { Scope } from './access.ts'

// Match both the query and published questions against the same vocabulary.
// A topic must agree before ordinary word overlap can influence ranking.
const topics = [
  /^(?:what is|how long is) (?:the )?(?:alcovia )?(?:program(?:me)?|alcovia)$|\bages?\b|who can join|eligib|program(?:me)? duration/,
  /reschedul|^(?:notice|how (?:much|many hours) notice)\b|(?:mov(?:e|ing)|change|shift).*session|session.*(?:limit|mov(?:e|ing)|change|per month|notice period)/,
  /refund|money back/,
  /(?:how long|duration|minutes|length).*(?:session|check.in)|(?:session|check.in).*(?:last|duration|minutes|length)/,
  /\bmiss(?:ed|es|ing)?\b.*session|session.*miss|no.show/,
  /contact.*coach|(?:reach|touch|message).*coach|coach.*(?:reply|contact)/,
  /progress.*report|report.*progress|parent.*update/,
  /(?:download|install).*\bapp\b|\bapp\b.*(?:download|install)|download link/,
  /\bworkshops?\b/,
  /(?:change|switch|replace|new|different).*\bmentor\b(?! sessions?\b)|mentor change/,
  /\b(?:pause[ds]?|pausing)(?:$| for | during |.*\bprogram(?:me)?\b)|program(?:me)?.*paus|put .*hold/,
  /roadmap/,
  /^(?!.*report).*progress|track.*milestone/,
  /payment|\bpay\b|instal+ment|upi|(?:credit|debit) card/,
  /sibling|second child|family discount/,
  /winter (?:break|holiday|closure)|holidays?\b|session.*(?:december|january|winter)|winter.*session/,
  /privacy|student data|data protect|protect.*data|who can see|data safe|information private/,
  /retention|renewal|coach.*discount|discount.*coach/,
  /escalat|\bsla\b/,
  /whatsapp|support hours/,
  /certificate|portfolio/,
  /\b(?:university|college)\b|^applications?$/,
]

function normalize(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function search(scope: Scope, query: string) {
  const current = new Map<string, Scope['faqs'][number]>()
  for (const f of scope.faqs) {
    const key = normalize(f.question)
    const previous = current.get(key)
    if (!previous || previous.updated_at < f.updated_at) current.set(key, f)
  }

  const q = normalize(query)
  const matches = topics.filter((pattern) => pattern.test(q))
  // A general discount query can match both policies. A specific internal
  // request must never fall back to an unrelated family policy.
  if (
    /^(?:(?:what|any|are there|do you offer) )?discounts?(?: available| are available| policy)?$/.test(
      q,
    )
  ) {
    matches.push(/\bdiscount\b/)
  }
  const words = new Set(q.split(' ').filter((word) => word.length >= 4))
  const ranked = []
  for (const [question, faq] of current) {
    const shared = matches.filter((pattern) => pattern.test(question)).length
    if (question !== q && !shared) continue
    const overlap = question.split(' ').filter((word) => words.has(word)).length
    const score = question === q ? Infinity : shared + overlap / (words.size + 1)
    ranked.push({ score, faq })
  }
  ranked.sort((a, b) => b.score - a.score)
  return ranked.map(({ faq: { faq_id, question, answer, updated_at } }) => ({
    faq_id,
    question,
    answer,
    updated_at,
  }))
}
