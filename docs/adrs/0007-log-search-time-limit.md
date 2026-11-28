---
date: 2026-11-28
status: Accepted
domain: api-design
related:
  - ADR-0001
  - ADR-0003
  - ADR-0006
---

# ADR-0007: Log search runs in a Worker with a time limit

## Context

`diagnostics.search` takes a caller-supplied regular expression and matches
it against the log buffer: up to 1000 entries, each with a message and a
stack. Under ADR-0001 the match runs in the answering GM's browser tab, so a
slow pattern freezes that tab and every request behind it.

#52 added a guard that refuses risky pattern shapes (nested quantifiers,
backreferences, adjacent repeats that can match the same text) and scans only
the first 500 characters of each field. Five review rounds each found
another shape the guard let through. Measurements in node then showed a
limit that no check of the pattern text can get past, because the cost also
depends on the text being searched (one non-matching 500-character field):

| Pattern | `aaaa…` | English prose |
|---|---|---|
| `.*e.*e.*x` | 0.9 ms | 318 ms |
| `.*a.*x` | 143 ms | 0.9 ms |
| `.*.*x` | 150 ms | 41 ms |

Across 2000 fields, 318 ms each is over ten minutes.

## Decision

1. **The match runs in a Worker that is terminated after
   `SEARCH_TIMEOUT_MS` (2000 ms).** `scripts/routes/log-search.js` builds the
   Worker from a Blob URL holding `WORKER_SOURCE`, so the module ships no
   extra file and needs no `module.json` entry. The route posts the
   timeframe- and level-filtered fields, already cut to 500 characters, and
   gets back the indices that match.
2. **A search that runs out of time answers `Validation Error`** (ADR-0003),
   with a message that names the limit. The pattern is the cause, so it is a
   client error; the bridge answers it with 400, which foundryvtt-mcp does not
   treat as a reason to pause the capability.
3. **The pattern guard stays**, as a cheap first filter that answers the
   common bad shapes at once instead of after two seconds. It is no longer
   what bounds the cost.
4. **Where no Worker can be made** (Node, jsdom), the match runs in the
   calling thread without a time limit. Foundry's client always runs in a
   browser.

## Consequences

- No pattern can hold the GM's tab for longer than about two seconds, plus
  the cost of copying at most 1000 × 2 × 500 characters to the Worker.
- One Worker per search, created and terminated each time. Searches are rare
  diagnostics calls, so no pool.
- The Blob Worker was checked in Chromium through Playwright, not yet in
  Foundry's own client page. If Foundry or a host serves a
  Content-Security-Policy without `worker-src blob:`, `new Worker` still
  succeeds and the Worker fires `error` once its script is refused (checked in
  Chromium with `worker-src 'self'`). `runLogSearch` then logs a warning and
  matches in the calling thread, without the time limit.
- The time limit starts when the job is posted, so Worker start-up counts
  against it. Start-up took under 25 ms in the checks above; on a slow GM
  machine a harmless search could come closer to the limit.
- Each search starts its own Worker, and concurrent searches are not
  limited. The API key is the gate (ADR-0005), and searches are rare
  diagnostics calls.
- A pattern that is slow only on some text can now fail with a time-out on a
  large buffer and succeed on a small one. The message says to simplify it.
