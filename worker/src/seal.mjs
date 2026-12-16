// worker/src/seal.mjs — libsodium `crypto_box_seal` (sealed box), the encryption GitHub requires for a repository secret (T28d, #468).
// Built from audited pure-JS primitives (tweetnacl box = X25519 + XSalsa20-Poly1305, blakejs = BLAKE2b) exactly as libsodium does it:
//   ephemeral key pair; nonce = BLAKE2b-192(ephemeral_pk || recipient_pk); output = ephemeral_pk || box(message, nonce, recipient_pk, ephemeral_sk).
// worker/test/seal.test.mjs opens the result with the recipient key (round trip) and checks the layout. The plain value is never returned, logged or kept.
import nacl from 'tweetnacl';
import { blake2b } from 'blakejs';

const enc = new TextEncoder();
const toB64 = (bytes) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); };
const fromB64 = (text) => Uint8Array.from(atob(String(text)), (c) => c.charCodeAt(0));
const concat = (a, b) => { const out = new Uint8Array(a.length + b.length); out.set(a); out.set(b, a.length); return out; };

/** Nonce of a sealed box. */
export const sealNonce = (ephemeralPk, recipientPk) => blake2b(concat(ephemeralPk, recipientPk), undefined, nacl.box.nonceLength);

/** `value` (string) sealed for the base64 public key of a repository -> base64 (the `encrypted_value` of the GitHub API). */
export async function sealForGitHub(value, publicKeyB64) {
  const recipient = fromB64(publicKeyB64);
  if (recipient.length !== nacl.box.publicKeyLength) throw new Error('public-key');
  const eph = nacl.box.keyPair();
  const message = enc.encode(value);
  const boxed = nacl.box(message, sealNonce(eph.publicKey, recipient), recipient, eph.secretKey);
  eph.secretKey.fill(0);
  message.fill(0);
  return toB64(concat(eph.publicKey, boxed));
}
