// Sealed box of worker/src/seal.mjs (T28d, #468): round trip with the recipient key and the libsodium layout. Runs with the worker's own dependencies: `cd worker && npm ci && npm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import nacl from 'tweetnacl';
import { sealForGitHub, sealNonce } from '../src/seal.mjs';

const b64 = (u) => Buffer.from(u).toString('base64');
const unb64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));

/** crypto_box_seal_open, the way libsodium (and GitHub) opens it. */
function sealOpen(sealed, pk, sk) {
  const epk = sealed.slice(0, nacl.box.publicKeyLength);
  return nacl.box.open(sealed.slice(nacl.box.publicKeyLength), sealNonce(epk, pk), epk, sk);
}

test('a sealed value opens with the secret key of the repository and with nothing else', async () => {
  const repo = nacl.box.keyPair();
  const value = 'ROUTINE_X_ID=trig_abc\nROUTINE_X_TOKEN=' + 'sk-' + 'ant-' + 'z'.repeat(20);
  const sealed = unb64(await sealForGitHub(value, b64(repo.publicKey)));
  assert.equal(sealed.length, nacl.box.publicKeyLength + nacl.box.overheadLength + new TextEncoder().encode(value).length);
  assert.equal(new TextDecoder().decode(sealOpen(sealed, repo.publicKey, repo.secretKey)), value);
  const other = nacl.box.keyPair();
  assert.equal(sealOpen(sealed, other.publicKey, other.secretKey), null);
  assert.ok(!Buffer.from(sealed).toString('latin1').includes('trig_abc'), 'no plain text inside');
});

test('every call uses a new ephemeral key (two seals of one value differ)', async () => {
  const repo = nacl.box.keyPair();
  assert.notEqual(await sealForGitHub('x', b64(repo.publicKey)), await sealForGitHub('x', b64(repo.publicKey)));
});

test('a public key of a wrong length is refused', async () => {
  await assert.rejects(sealForGitHub('x', b64(new Uint8Array(16))), /public-key/);
});
