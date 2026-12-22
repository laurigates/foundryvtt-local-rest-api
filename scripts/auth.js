/**
 * API key handling on the module side (ADR-0008).
 *
 * Everything the module stores or receives is visible to players: world
 * settings are sent to every client, and Foundry relays the bridge's socket
 * messages to every client. So the key itself is neither stored nor received.
 * The API key is the seed of an Ed25519 key pair: the bridge signs each
 * request with it, and the module keeps only the public half (the verifier).
 *
 * `bridge-server/lib/request-signer.js` holds the signing half. Both derive
 * the seed the same way; a shared test vector guards that.
 *
 * Needs `crypto.subtle`, which browsers offer only in a secure context (HTTPS
 * or localhost).
 */

const SEED_CONTEXT = 'foundryvtt-local-rest-api/request-signing/v1:';

/** PKCS#8 wrapping of a raw 32-byte Ed25519 seed (RFC 8410). */
const PKCS8_ED25519_PREFIX = Uint8Array.from([
  0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20
]);

function toBase64Url(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

function fromBase64Url(text) {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

/** Whether this page can derive verifiers and check signatures. */
export function canVerifyRequests() {
  return Boolean(globalThis.crypto?.subtle);
}

export class AuthManager {
  constructor() {
    this.verifier = '';
    this.publicKey = null; // imported lazily from this.verifier
  }

  /**
   * Generate a random API key (256 bits by default), URL-safe base64.
   */
  generateApiKey(length = 32) {
    return toBase64Url(crypto.getRandomValues(new Uint8Array(length)));
  }

  /**
   * The public half of an API key, safe to store where players can read it.
   * @param {string} apiKey
   * @returns {Promise<string>} base64url Ed25519 public key
   */
  async deriveVerifier(apiKey) {
    const text = new TextEncoder().encode(SEED_CONTEXT + apiKey);
    const seed = new Uint8Array(await crypto.subtle.digest('SHA-256', text));
    const pkcs8 = new Uint8Array([...PKCS8_ED25519_PREFIX, ...seed]);
    const privateKey = await crypto.subtle.importKey('pkcs8', pkcs8, 'Ed25519', true, ['sign']);
    return (await crypto.subtle.exportKey('jwk', privateKey)).x;
  }

  /**
   * @param {string} verifier  A value from deriveVerifier, or '' for no key
   */
  setVerifier(verifier) {
    this.verifier = verifier || '';
    this.publicKey = null;
  }

  /**
   * Check a signed message and return the request inside it.
   *
   * The signature covers the sender's user id. Foundry's server supplies the
   * real `senderId`, so another user who replays a captured message is
   * refused and never receives its answer.
   *
   * @param {{signed?: string, signature?: string}} message
   * @param {string} [senderId]  The sending user, as reported by Foundry's server
   * @returns {Promise<object|null>} The signed request, or null when refused
   */
  async openRequest(message, senderId) {
    const { signed, signature } = message ?? {};
    if (!this.verifier || !senderId) return null;
    if (typeof signed !== 'string' || typeof signature !== 'string') return null;
    try {
      this.publicKey ??= crypto.subtle.importKey(
        'raw',
        fromBase64Url(this.verifier),
        'Ed25519',
        false,
        ['verify']
      );
      const valid = await crypto.subtle.verify(
        'Ed25519',
        await this.publicKey,
        fromBase64Url(signature),
        new TextEncoder().encode(signed)
      );
      if (!valid) return null;
      const request = JSON.parse(signed);
      return request?.senderId === senderId ? request : null;
    } catch (error) {
      console.error('Foundry Local REST API | Could not check a request signature:', error);
      return null;
    }
  }
}
