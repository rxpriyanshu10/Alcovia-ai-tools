import type { Scope } from './access.ts'

// Small, curated vocabulary. Require a distinguishing topic instead of
// returning another policy just because it also mentions a coach or session.
const topics: Record<string, RegExp> = {
  F001: /^what is (?:the )?(?:alcovia )?(?:program(?:me)?|alcovia)\??$|\bages?\b|who can join|eligib|program(?:me)? duration/,
  F017: /reschedul|move .*session|notice|change .*session|session.*(?:limit|move|change)/,
  F018: /refund|money back/,
  F004: /(?:how long|duration|minutes|length).*(?:session|check.in)|(?:session|check.in).*(?:last|duration|minutes|length)/,
  F005: /miss(?:ed|es|ing)?\b|no.show/,
  F006: /contact|reach .*coach|coach.*reply|message .*coach/,
  F007: /report|parent.*update/,
  F008: /download|install/,
  F009: /workshop/,
  F010: /(?:change|switch|replace|new|different).*mentor|mentor.*change/,
  F011: /paus|put .*hold/,
  F012: /roadmap/,
  F013: /progress|track|milestone/,
  F014: /payment|pay\b|instal+ment|upi|card/,
  F015: /sibling|second child|family discount/,
  F016: /winter|holiday|break|december|january/,
  F019: /privacy|student data|data protect|protect.*data|who can see|data safe/,
  F020: /retention|renewal|coach.*discount|discount.*coach/,
  F021: /escalat|sla\b/,
  F022: /whatsapp|support hours/,
  F023: /certificate|portfolio/,
  F024: /university|college|application/,
}

export function search(scope: Scope, query: string) {
  const current = new Map<string, Scope['faqs'][number]>()
  for (const f of scope.faqs) {
    const previous = current.get(f.question)
    if (!previous || previous.updated_at < f.updated_at) current.set(f.question, f)
  }
  const q = query.toLowerCase().replace(/\s+/g, ' ')
  const exact = [...current.values()].find(
    (f) => f.question.toLowerCase().replace(/\?$/, '') === q.replace(/\?$/, ''),
  )
  const matches = exact ? [exact] : [...current.values()].filter((f) => topics[f.faq_id]?.test(q))
  return matches.map(({ faq_id, question, answer, updated_at }) => ({
    faq_id,
    question,
    answer,
    updated_at,
  }))
}
