/**
 * Signs the requests the bridge sends to the module (ADR-0008).
 *
 * Foundry relays a module's socket messages to every connected client, so a
 * request must not carry the API key. The key seeds an Ed25519 key pair; the
 * module holds only the public half and checks the signature.
 *
 * `scripts/auth.js` in the module holds the verifying half and derives the
 * seed the same way; a shared test vector guards that.
 */

import { createHash, createPrivateKey, sign } from 'crypto';

const SEED_CONTEXT = 'foundryvtt-local-rest-api/request-signing/v1:';

/** PKCS#8 wrapping of a raw 32-byte Ed25519 seed (RFC 8410). */
const PKCS8_ED25519_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');

/**
 * @param {string} apiKey
 * @returns {import('crypto').KeyObject} The Ed25519 private key the API key stands for
 */
export function signingKey(apiKey) {
  const seed = createHash('sha256')
    .update(SEED_CONTEXT + apiKey)
    .digest();
  return createPrivateKey({
    key: Buffer.concat([PKCS8_ED25519_PREFIX, seed]),
    format: 'der',
    type: 'pkcs8'
  });
}

/**
 * Wrap a request in a signed message.
 *
 * The module acts only on what is inside `signed`; `type` and `requestId` are
 * repeated outside it so that a refusal can be matched to its request.
 *
 * @param {import('crypto').KeyObject} key  From signingKey
 * @param {object} request                  type, requestId, params and body
 * @param {string|null} senderId            The Foundry user the bridge is logged in as
 */
export function signRequest(key, request, senderId) {
  const signed = JSON.stringify({ ...request, senderId });
  return {
    type: request.type,
    requestId: request.requestId,
    signed,
    signature: sign(null, Buffer.from(signed), key).toString('base64url')
  };
}
