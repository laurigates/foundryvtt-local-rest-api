import { createPublicKey } from 'crypto';
import { signingKey, signRequest } from '../../lib/request-signer.js';
import { openSigned } from '../helpers/signed-request.js';

const API_KEY = 'test-vector-key';
// The same value is asserted in the module's tests/unit/auth.test.js
const VERIFIER = 'opxV54F4_QTqgOiaAY82znuXaCUGqoze-OzcXOKYVh4';

describe('request signer (ADR-0008)', () => {
  test('derives the key pair the module expects', () => {
    expect(createPublicKey(signingKey(API_KEY)).export({ format: 'jwk' }).x).toBe(VERIFIER);
  });

  test('signs the request together with the sender, and leaves the key out', () => {
    const request = { type: 'dice.roll', requestId: 'r1', params: {}, body: { formula: '1d20' } };
    const message = signRequest(signingKey(API_KEY), request, 'aaaaBridgeUser01');

    expect(Object.keys(message).sort()).toEqual(['requestId', 'signature', 'signed', 'type']);
    expect(message).toMatchObject({ type: 'dice.roll', requestId: 'r1' });
    expect(openSigned(message, API_KEY)).toEqual({ ...request, senderId: 'aaaaBridgeUser01' });
    expect(openSigned(message, 'another-key')).toBeNull();
    expect(JSON.stringify(message)).not.toContain(API_KEY);
  });
});
