import { jwtVerify } from 'jose';

const LOGOUT_EVENT = 'http://schemas.openid.net/event/backchannel-logout';

/** Validates an OIDC back-channel logout token and returns its claims. */
export async function verifyLogoutToken(token, { keys, issuer, clientId }) {
  const { payload } = await jwtVerify(token, keys, {
    issuer,
    audience: clientId,
    requiredClaims: ['iat'],
    maxTokenAge: '5 minutes',
  });

  if (!payload.events || !(LOGOUT_EVENT in payload.events)) {
    throw new Error('Not a logout token');
  }
  if (payload.nonce !== undefined) {
    throw new Error('Logout token must not contain a nonce');
  }
  if (!payload.sid && !payload.sub) {
    throw new Error('Logout token has neither sid nor sub');
  }
  return payload;
}

/** Remembers which local sessions belong to which Keycloak session. */
export function createSessionIndex() {
  const entries = new Map();

  return {
    add(localId, { sid, sub }) {
      entries.set(localId, { sid, sub });
    },
    remove(localId) {
      entries.delete(localId);
    },
    /** Removes and returns the local session ids matched by a logout token. */
    take({ sid, sub }) {
      const matches = [...entries]
        .filter(([, entry]) => (sid ? entry.sid === sid : entry.sub === sub))
        .map(([localId]) => localId);
      matches.forEach((localId) => entries.delete(localId));
      return matches;
    },
  };
}
