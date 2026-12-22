import { createPublicKey, verify } from 'crypto';
import { signingKey } from '../../lib/request-signer.js';

/**
 * What the module does with a bridge message, for mock Foundry servers.
 * @returns {object|null} The signed request, or null when `apiKey` did not sign it
 */
export function openSigned(message, apiKey) {
  if (!message?.signed || !message?.signature) return null;
  const valid = verify(
    null,
    Buffer.from(message.signed),
    createPublicKey(signingKey(apiKey)),
    Buffer.from(message.signature, 'base64url')
  );
  return valid ? JSON.parse(message.signed) : null;
}
