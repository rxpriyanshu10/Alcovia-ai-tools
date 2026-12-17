# Alcovia assistant tools

Use Node.js 22.21+ and npm. From the repository root, run `npm ci && npm start`.
After installation, `npm start` serves [GET /tools](http://127.0.0.1:3000/tools) on loopback by default.
Set `HOST` or `PORT` to override. Run `npm test` and `npm run typecheck` for verification. Tests use isolated logs.

Send JSON to `POST /tools/<name>` using the examples in [sample_calls.json](data/sample_calls.json).
Discovery returns an array of tools with argument schemas in `parameters`. Check `ok` even on HTTP 200.
`POST /reset` reloads the original fixtures and clears the action log.

## Access and privacy

- As specified in the [brief](ASSIGNMENT.md), the calling app authenticates and supplies the identity. Keep this test service private. Anyone with network access can assert an identity or reset it.
- Teens see themselves. Parents and coaches need reciprocal links. Missing and inaccessible IDs both return `forbidden` to prevent enumeration. Name searches return all accessible matches, including both Aaravs for C02.
- The loader drops contact details and internal notes, including S010’s injected instructions and S012’s sensitive note. All roles get only the family summary or null. Feedback and escalation text remain inert JSON.

## Data decisions

- Time comes from `meta.json` (21 December 2026, 10 AM IST). Compare instants across UTC and IST. Deduplicate S057. S006 is past despite its stored status. Upcoming excludes cancellations. Unfiltered history preserves S068, but upcoming returns `needs_clarification` because it falls during winter break.
- Interpret slash dates as DD/MM/YYYY and normalize the lowercase progress ID. Ranges include both endpoints. L057 disputes ST002’s prototype status. Flag newer notes that explicitly mark a named completed milestone pending. Other wording may go undetected. ST015 has no roadmap (`not_found`) or progress (empty list).
- Filter FAQs by audience first (internal means coaches), then keep the newest answer per question. Exact questions and curated topic patterns favor precision and may miss paraphrases. F017 and F018 supersede F002 and F003.

## Actions

All authorized roles can act. Paused students retain support and history but cannot reschedule.
Require 12 hours’ notice for both times and count up to three changes per student in the IST month of the request. Reject unchanged times, student or mentor overlaps, and 30 December through 3 January inclusive. Repeated feedback or escalation creates separate records because the contract has no retry key.

Run one process per working directory. Actions append to Git-ignored `actions_log.jsonl` before changing state. Keep it private. Startup revalidates and replays it to restore bookings, quotas and IDs. No external messages are sent.
