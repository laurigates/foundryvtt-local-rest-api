---
date: 2026-11-28
status: Accepted
domain: api-design
related:
  - ADR-0001
  - ADR-0003
  - ADR-0004
  - ADR-0005
---

# ADR-0006: Named operations only — no script execution, read-only apart from dice

## Context

ADR-0001 runs request handling inside a Gamemaster's browser client, where
module code has the full `game.*` API and the GM's permissions. Whatever the
bridge forwards runs with those permissions.

The surface has always been a fixed set of operations: the bridge sends a
message `type` of the form `<category>.<action>` (`actors.search`,
`actors.get`, `dice.roll`, `compendium.search`, `diagnostics.logs`, …),
`SocketMessageHandler` validates the input for that type and dispatches it to
one handler in `scripts/routes/`, and an unknown type fails. No route accepts
script source, and apart from `dice.roll` (which may post the roll to chat
through `Roll#toMessage`) no route creates, updates or deletes documents.

That was never written down as a decision. Other Foundry REST relays expose a
generic "execute this JavaScript" endpoint, and a client or contributor
reading only this repository's code could reasonably assume such an endpoint
is a missing feature here rather than an excluded one. foundryvtt-mcp#304
built adapter bindings on a third-party relay's `/execute-js` route for that
reason.

## Decision

1. **Every operation is named.** A request names one `<category>.<action>`
   that the module registers, with its own handler and a response under
   ADR-0003's `{success, data}` contract. An unknown name is an error. It is
   never interpreted as code. Every new operation also gets its own input
   validator; `items.*`, `scenes.*`, `world.*` and `diagnostics.*` predate
   this rule and still pass through `validateInput` unchecked (known debt,
   tracked in #47).
2. **No script execution, ever.** No route, setting or debug mode evaluates
   caller-supplied JavaScript, macro source, or expressions (`eval`,
   `new Function`, dynamic `import()` of a caller-supplied URL, executing a
   macro by body). Running a macro that already exists in the world would
   need its own named operation and its own ADR.
3. **Read-only apart from dice.** Document writes stay on foundryvtt-mcp's
   Socket.IO `modifyDocument` path (foundryvtt-mcp ADR-0011), where Foundry's
   own permission checks apply to the writing user. A write route here needs
   a superseding ADR first.
4. **Adding an operation** means, in one change: the module handler in
   `scripts/routes/`, its validator in `SocketMessageHandler.validateInput`,
   the bridge route in `bridge-server/routes/`, a test of the response shape
   (as in `tests/unit/socket-handler-bridge-shape.test.js`), and the endpoint
   in `docs/usage.md`.
5. **Operations for other systems and modules** (foundryvtt-mcp's planned
   adapters, foundryvtt-mcp ADR-0015) follow the same rules. Whether they live
   in this module or in a companion module that registers them, they are
   named, validated, versioned with Foundry `compatibility` ranges, and
   answered under ADR-0003.

## Consequences

- The attack surface is the list of named operations, which can be read and
  audited from `scripts/routes/` and `bridge-server/routes/`. A leaked API key
  (ADR-0005) gives read access and dice rolls (which can post chat messages
  as the answering GM), not code execution as the GM.
- Two unreachable leftovers sit outside this surface and are slated for
  removal: `AuthManager.createApiUser` (`scripts/auth.js`, a `User.create`
  nothing calls) and `scripts/http-server.js` (an older `getRoute` dispatch
  that bypasses `validateInput`). Neither is wired to a route (#47).
- A capability that needs browser-side code costs a module release; it cannot
  be shipped from the client side alone. That is intended.
- Clients that need a generic scripting hook are out of scope for this module.
