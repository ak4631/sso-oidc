import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SignJWT, generateKeyPair } from 'jose';
import { createSessionIndex, verifyLogoutToken } from '../src/backchannel.js';

const issuer = 'http://localhost:8080/realms/onesso';
const events = { 'http://schemas.openid.net/event/backchannel-logout': {} };
const { publicKey, privateKey } = await generateKeyPair('RS256');
const options = { keys: publicKey, issuer, clientId: 'app1' };

const sign = (claims, audience = 'app1') => new SignJWT(claims)
  .setProtectedHeader({ alg: 'RS256' })
  .setIssuer(issuer)
  .setAudience(audience)
  .setIssuedAt()
  .setExpirationTime('2m')
  .sign(privateKey);

test('accepts a valid logout token', async () => {
  const claims = await verifyLogoutToken(await sign({ events, sid: 's1' }), options);
  assert.equal(claims.sid, 's1');
});

test('rejects tokens that are not valid logout tokens', async () => {
  const bad = [
    sign({ sid: 's1' }),
    sign({ events, sid: 's1', nonce: 'n' }),
    sign({ events }),
    sign({ events, sid: 's1' }, 'app2'),
  ];
  for (const token of await Promise.all(bad)) {
    await assert.rejects(verifyLogoutToken(token, options));
  }
});

test('ends only the sessions belonging to the logged-out Keycloak session', () => {
  const index = createSessionIndex();
  index.add('local-1', { sid: 's1', sub: 'u1' });
  index.add('local-2', { sid: 's2', sub: 'u1' });
  assert.deepEqual(index.take({ sid: 's1', sub: 'u1' }), ['local-1']);
  assert.deepEqual(index.take({ sub: 'u1' }), ['local-2']);
});
