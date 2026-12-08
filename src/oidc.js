import * as client from 'openid-client';
import { createRemoteJWKSet } from 'jose';

/** OIDC operations for one app. Discovery runs on first use, so Keycloak may start later. */
export function createOidc(app) {
  const redirectUri = `${app.baseUrl}/callback`;
  let discovered;
  let jwks;

  async function configuration() {
    discovered ??= client
      .discovery(new URL(app.issuer), app.clientId, app.clientSecret, undefined, {
        // Plain HTTP is only acceptable because this lab runs on localhost.
        execute: app.issuer.startsWith('http://') ? [client.allowInsecureRequests] : [],
      })
      .catch((error) => {
        discovered = undefined;
        throw error;
      });
    return discovered;
  }

  return {
    async startLogin() {
      const config = await configuration();
      const checks = {
        codeVerifier: client.randomPKCECodeVerifier(),
        state: client.randomState(),
        nonce: client.randomNonce(),
      };
      const url = client.buildAuthorizationUrl(config, {
        redirect_uri: redirectUri,
        scope: 'openid profile email',
        code_challenge: await client.calculatePKCECodeChallenge(checks.codeVerifier),
        code_challenge_method: 'S256',
        state: checks.state,
        nonce: checks.nonce,
      });
      return { url: url.href, checks };
    },

    async finishLogin(requestUrl, checks) {
      const config = await configuration();
      const tokens = await client.authorizationCodeGrant(
        config,
        new URL(requestUrl, app.baseUrl),
        {
          pkceCodeVerifier: checks.codeVerifier,
          expectedState: checks.state,
          expectedNonce: checks.nonce,
          idTokenExpected: true,
        },
      );
      return { claims: tokens.claims(), idToken: tokens.id_token };
    },

    async logoutUrl(idToken) {
      const config = await configuration();
      return client.buildEndSessionUrl(config, {
        post_logout_redirect_uri: `${app.baseUrl}/`,
        id_token_hint: idToken,
      }).href;
    },

    async keys() {
      const config = await configuration();
      jwks ??= createRemoteJWKSet(new URL(config.serverMetadata().jwks_uri));
      return jwks;
    },
  };
}
