---
date: 2026-12-22
status: Proposed
domain: authentication
supersedes: ADR-0005
related:
  - ADR-0001
  - ADR-0004
---

# ADR-0008: The bridge signs requests; the module stores only a public key

## Context

ADR-0005 accepted that players can read the API key, because it is a world
setting and world settings are sent to every client (#5). Moving the key out
of the setting is not enough. Players see it in a second place: Foundry
relays a module's socket messages to every connected client (ADR-0004), and
the bridge put the key in each request. Any player could log it with one
`game.socket.on` call.

A player who has the key does not need the bridge's HTTP port. They can send a
request on the module's socket event themselves, and the GM's browser answers
them with everything that GM can read.

So whatever the module stores, and whatever the bridge sends, has to be
useless to a player who sees both.

## Decision

- The API key stays one random 256-bit string per world, and HTTP clients send
  it to the bridge as before. The bridge holds it in `API_KEY`.
- The key is the seed of an Ed25519 key pair (SHA-256 over a fixed context
  string and the key). The bridge signs with the private half. The module
  stores the public half, the **verifier**, in the world setting
  `api-key-verifier`.
- A request on the socket is `{type, requestId, signed, signature}`. `signed`
  is the JSON text of `{type, requestId, params, body, senderId}`, and the
  module acts only on what is inside it.
- `senderId` is the Foundry user the bridge is logged in as. The module
  compares it with the sender Foundry's server reports, so a player who
  resends a captured message is refused.
- A response is not signed: the module has no secret to sign with. The bridge
  instead checks who sent it. Foundry's server reports the sender's user id,
  and the bridge accepts a response only from a user whose role makes them a
  Gamemaster (Assistant or higher, as `User#isGM`). Otherwise a player, who
  sees each request, could answer it first with false data. The bridge reads
  the roles with Foundry's `world` request when it connects, and follows later
  changes from Foundry's document broadcasts.
- The key is shown once, in the window that generated it. It is not printed,
  logged or stored, and the module no longer generates one unasked.
- A plain-text key left by 2.x is replaced by its verifier when any GM who may
  change settings loads the world, not only the active GM, which can be the
  bridge itself. It keeps working, but the GM is told to regenerate it. An
  existing verifier is never replaced this way.
- The per-user keys in user flags are removed. Nothing used them, and user
  flags are readable by players too. Keys already stored there are deleted when
  a GM loads the world.

## Consequences

- **The answering GM's page must be a secure context**: HTTPS, or `localhost`.
  Browsers offer `crypto.subtle` nowhere else. On plain HTTP to another host
  the module says so and refuses requests. An unattended GM browser on an
  internal HTTP address needs Chrome's
  `--unsafely-treat-insecure-origin-as-secure=<origin>` together with
  `--user-data-dir` (checked in Chromium 159; the headless shell build ignores
  the flag).
- The browser must support Ed25519 in WebCrypto: Chrome 137, Firefox 129 or
  Safari 17, or later.
- **The bridge and the module must be updated together.** Each refuses the
  other's older version with 401. This is a major release.
- If Foundry does not send its users, the bridge refuses responses and says
  why; it asks again after 30 seconds.
- A 2.x key is only converted by a GM who may change settings, on a page that
  is a secure context. Until then it stays readable, and nothing accepts it.
- `world` returns the whole world's data, so each connection of the bridge
  costs Foundry about what loading the world in one more browser does.
- Keys exposed before the update stay exposed. Rotate after both parts are
  updated; a key generated before that leaks the same way.
- The key must stay random. A verifier lets anyone test guesses offline, which
  is hopeless against 256 random bits but not against a chosen password. The
  module only accepts keys it generated.
- The key is still the only gate (ADR-0004): whoever holds it reads everything
  the answering GM can.

## Alternatives

- **Store a hash of the key.** Fixes the setting, not the socket messages.
- **HMAC with a key kept in the GM's browser** (a client setting, as
  foundryvtt-mediasoup-webrtc does for its SFU tokens). Works only in browsers
  where the key was entered, while any GM may be the one answering.
- **Send requests to GMs only**, with Foundry's `recipients` option. The bridge
  would need a trustworthy list of GM users first, and the key would still be
  on the wire.
