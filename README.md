# Alcovia assistant tools

With Node.js 22.21+ and npm, run `npm ci && npm start` from the repository root. After installation, use `npm start`. Override the loopback address and port with `HOST` and `PORT`.

- [GET /tools](http://127.0.0.1:3000/tools) lists eight tools with JSON schemas in `parameters`. Send [example requests](data/sample_calls.json) to `POST /tools/<name>`. Check `ok` even on HTTP 200.
- `POST /reset` restores the fixtures and clears the action log and counters. Run `npm test` and `npm run typecheck` for verification. Tests use isolated logs.

## Access and data decisions

- Keep the service private. The [brief](https://github.com/gaurav-alcovia/sde-intern-take-home/blob/main/ASSIGNMENT.md) assumes the app supplies authenticated identities. Direct clients can assert identities or reset state.
- Teens see themselves. Parents and coaches need reciprocal links. Unknown and inaccessible IDs return `forbidden`. Name searches preserve both Aaravs for C02. The loader drops contacts and internal notes, including S010’s injection and S012’s confidential note. Everyone gets only family summaries or null.
- Use `meta.json` time (21 December 2026, 10 AM IST). Compare instants, deduplicate S057 and classify S006 as past. Upcoming excludes cancellations and flags S068’s winter-break conflict with `needs_clarification`. Unfiltered history retains it.
- Normalize day-first slash dates and lowercase progress IDs. Date bounds are inclusive. ST015 has no roadmap (`not_found`) or progress (empty list). L057 disputes ST002’s prototype completion, so the roadmap returns `needs_clarification`. Detection requires explicit wording near the milestone title.
- Filter internal FAQs to coaches before ranking. Latest answers win (F017 and F018). Topic matching can miss paraphrases.

## Actions

All authorized roles may act. Paused students retain support and history only. Both booking times need 12 hours’ notice. Allow three moves per student per IST request month. Reject unchanged times, student or mentor overlaps, and 30 December through 3 January inclusive.

Run one process per working directory. Keep `actions_log.jsonl` private. Actions append before mutation and replay on startup. Repeated feedback and escalations create distinct records. No external messages are sent.
