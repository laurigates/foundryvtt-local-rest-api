/**
 * @jest-environment @stryker-mutator/jest-runner/jest-env/node
 *
 * API key handling on the module side (ADR-0008). Runs in Node because jsdom
 * has no `crypto.subtle`; messages are signed with Node's own Ed25519, as the
 * bridge does. The environment is Jest's node one plus the hooks that
 * `npm run test:mutation` needs.
 */

import { sign, webcrypto } from 'crypto';
import { AuthManager, canVerifyRequests } from '../../scripts/auth.js';
import { signingKey, signRequest } from '../../bridge-server/lib/request-signer.js';

const API_KEY = 'test-vector-key';
// The same value is asserted in bridge-server/tests/unit/request-signer.test.js
const VERIFIER = 'opxV54F4_QTqgOiaAY82znuXaCUGqoze-OzcXOKYVh4';
const BRIDGE_USER = 'aaaaBridgeUser01';

const request = { type: 'actors.search', requestId: 'r1', params: { query: {} }, body: null };

function signedBy(apiKey, senderId = BRIDGE_USER) {
  return signRequest(signingKey(apiKey), request, senderId);
}

describe('AuthManager', () => {
  let auth;

  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    auth = new AuthManager();
    auth.setVerifier(VERIFIER);
  });
  afterEach(() => jest.restoreAllMocks());

  describe('generateApiKey', () => {
    test('returns 256 random bits as URL-safe base64', () => {
      const random = jest.spyOn(webcrypto, 'getRandomValues');
      const key = auth.generateApiKey();
      expect(random.mock.calls[0][0]).toHaveLength(32);
      expect(key).toMatch(/^[A-Za-z0-9_-]{43}$/);
    });

    test('returns a different key each time', () => {
      expect(auth.generateApiKey()).not.toBe(auth.generateApiKey());
    });
  });

  describe('deriveVerifier', () => {
    test('matches the shared test vector', async () => {
      expect(await auth.deriveVerifier(API_KEY)).toBe(VERIFIER);
    });

    test('works for a generated key and does not contain it', async () => {
      const key = auth.generateApiKey();
      const verifier = await auth.deriveVerifier(key);
      expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(verifier).not.toBe(key);
    });
  });

  describe('openRequest', () => {
    test('returns the signed request', async () => {
      expect(await auth.openRequest(signedBy(API_KEY), BRIDGE_USER)).toEqual({
        ...request,
        senderId: BRIDGE_USER
      });
    });

    test('refuses a message replayed by another user', async () => {
      expect(await auth.openRequest(signedBy(API_KEY), 'bbbbbbbbPlayer01')).toBeNull();
    });

    test('refuses a message without a sender', async () => {
      expect(await auth.openRequest(signedBy(API_KEY, null), undefined)).toBeNull();
    });

    test('refuses a signature made with another key', async () => {
      expect(await auth.openRequest(signedBy('another-key'), BRIDGE_USER)).toBeNull();
    });

    test('refuses changed content', async () => {
      const message = signedBy(API_KEY);
      message.signed = message.signed.replace('actors.search', 'world.info');
      expect(await auth.openRequest(message, BRIDGE_USER)).toBeNull();
    });

    test('ignores fields outside the signed content', async () => {
      const message = { ...signedBy(API_KEY), type: 'world.info', body: { forged: true } };
      expect(await auth.openRequest(message, BRIDGE_USER)).toMatchObject(request);
    });

    test('refuses the API key itself, and what a player can read', async () => {
      for (const apiKey of [API_KEY, VERIFIER]) {
        expect(await auth.openRequest({ ...request, auth: { apiKey } }, BRIDGE_USER)).toBeNull();
      }
      expect(await auth.openRequest(signedBy(VERIFIER), BRIDGE_USER)).toBeNull();
    });

    test('refuses everything while no key is set, or after it is replaced', async () => {
      const message = signedBy(API_KEY);
      expect(await auth.openRequest(message, BRIDGE_USER)).not.toBeNull();
      auth.setVerifier(await auth.deriveVerifier('new-key'));
      expect(await auth.openRequest(message, BRIDGE_USER)).toBeNull();
      auth.setVerifier('');
      expect(await auth.openRequest(message, BRIDGE_USER)).toBeNull();
    });

    test('refuses malformed messages without throwing', async () => {
      const notJson = 'not json';
      const messages = [
        null,
        {},
        { signed: '{}', signature: 'not base64 !' },
        { signed: 1, signature: 2 },
        {
          signed: notJson,
          signature: sign(null, Buffer.from(notJson), signingKey(API_KEY)).toString('base64url')
        }
      ];
      for (const message of messages) {
        expect(await auth.openRequest(message, BRIDGE_USER)).toBeNull();
      }
    });
  });

  test('canVerifyRequests reports an insecure context, where crypto.subtle is missing', () => {
    expect(canVerifyRequests()).toBe(true);
    jest.spyOn(webcrypto, 'subtle', 'get').mockReturnValue(undefined);
    expect(canVerifyRequests()).toBe(false);
  });
});
