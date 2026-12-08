# One SSO lab: Keycloak + four apps

## Architecture

```
                         Browser
        ┌──────────┬───────┴──┬──────────┐
        ▼          ▼          ▼          ▼
     App 1      App 2      App 3      App 4        Node/Express on your machine
     :3001      :3002      :3003      :3004
     client     client     client     client
      app1       app2       app3       app4
        └──────────┴─────┬────┴──────────┘
                         ▼
              Keycloak :8080 (Docker)
              realm "onesso", users, SSO session
```

Sign in (Authorization Code flow with PKCE):

1. The app redirects the browser to Keycloak.
2. You enter your password on Keycloak, never on the app.
3. Keycloak redirects back to `/callback` with a one-time code.
4. The app exchanges the code and its client secret for tokens, and creates its own session.
5. On the next app, Keycloak already has your session, so it returns a code without asking for a password.

Sign out: the app ends its session and sends you to Keycloak's logout. Keycloak then calls
`/backchannel-logout` on every other app you signed in to, and they end their sessions too.

## 1. Start

Open Docker Desktop first.

```bash
npm install
npm run setup     # creates config/apps.env with a random admin password
npm run kc:up     # Keycloak on http://localhost:8080
npm start         # apps on 3001-3004
```

## 2. Create the realm

1. Open http://localhost:8080 and sign in with `KEYCLOAK_ADMIN_USERNAME` /
   `KEYCLOAK_ADMIN_PASSWORD` from `config/apps.env`.
2. Open the realm selector, choose **Create realm**, name it `onesso`, **Create**.

Make sure `onesso` stays selected for every step below.

## 3. Create a test user

1. **Users** > **Create new user**.
2. Set username, email, first name and last name. Turn **Email verified** on. **Create**.
3. **Credentials** tab > **Set password**. Turn **Temporary** off.

## 4. Add the four clients

**Clients** > **Create client**, once per app.

| Screen | Field | Value for app1 |
|---|---|---|
| General settings | Client type | OpenID Connect |
| | Client ID | `app1` |
| Capability config | Client authentication | **On** |
| | Authentication flow | **Standard flow** only |
| Login settings | Root URL | `http://localhost:3001` |
| | Valid redirect URIs | `http://localhost:3001/callback` |
| | Valid post logout redirect URIs | `http://localhost:3001/` |
| | Web origins | `http://localhost:3001` |

Save, then on the client's **Settings** tab, under **Logout settings**:

| Field | Value for app1 |
|---|---|
| Front channel logout | **Off** (it is on by default and would bypass the next field) |
| Backchannel logout URL | `http://host.docker.internal:3001/backchannel-logout` |
| Backchannel logout session required | On |

Save. Open the **Credentials** tab and copy the **Client secret** into
`APP1_CLIENT_SECRET` in `config/apps.env`.

Repeat for `app2` (3002), `app3` (3003) and `app4` (3004), then restart `npm start`.

`host.docker.internal` is needed only for the back-channel URL, because Keycloak calls it from
inside Docker. The other URLs are opened by your browser, so they use `localhost`.

## 5. Test

| Test | Expected |
|---|---|
| Sign in on :3001 | Keycloak login page, then your claims on App 1 |
| Open :3002 and click sign in | No password prompt; same `sid` as App 1 |
| Repeat on :3003 and :3004 | Same |
| **Sign out everywhere** on :3002, then reload the others | All show signed out |
| Keycloak **Sessions** > sign the user out, then reload the apps | All show signed out |

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Invalid parameter: redirect_uri` | Valid redirect URIs must match exactly, port included |
| `unauthorized_client` or invalid client credentials | Secret in `config/apps.env` is wrong, or `npm start` was not restarted |
| Error on `/login` mentioning discovery or 404 | Keycloak is still starting, or the realm is not named `onesso` |
| Other apps stay signed in after logout | Check Front channel logout is off and the back-channel URL uses `host.docker.internal` |

`npm run kc:down` stops Keycloak and keeps your realm. App sessions are held in memory, so
restarting `npm start` signs you out of the apps.

This setup is for local testing only: Keycloak runs in dev mode over plain HTTP.

## Code internals

One Node process runs four copies of the same Express app. Only the port, client ID and client
secret differ.

| File | Job |
|---|---|
| [`src/server.js`](../src/server.js) | Starts the four apps |
| [`src/config.js`](../src/config.js) | Builds each app's settings from `config/apps.env` |
| [`src/app.js`](../src/app.js) | Routes and local sessions |
| [`src/oidc.js`](../src/oidc.js) | Login, logout URL and signing keys from Keycloak |
| [`src/backchannel.js`](../src/backchannel.js) | Validates logout calls from Keycloak and finds the sessions to end |
| [`src/views.js`](../src/views.js) | HTML pages |

### Discovery

The apps do not hardcode Keycloak's endpoints. On first use, `configuration()` in `oidc.js`
fetches `<issuer>/.well-known/openid-configuration`, which lists the login, token, logout and key
URLs. The result is cached. A failure clears the cache, so the next request retries.

### Login

1. `GET /login` calls `startLogin()`, which creates three random values, saves them in the
   session and redirects the browser to Keycloak.

   | Value | Protects against |
   |---|---|
   | `state` | A forged callback being slipped into your browser (CSRF) |
   | `nonce` | An old ID token being replayed |
   | `codeVerifier` (PKCE) | A stolen code being used by someone else. Only its hash is sent at this step |

2. Keycloak checks the password and redirects to `/callback?code=...&state=...`.
3. `GET /callback` calls `finishLogin()`. The app's server sends the code, client secret and
   `codeVerifier` directly to Keycloak and receives tokens. The `openid-client` library checks
   `state`, `nonce` and the ID token claims.
4. The app issues a new session ID, stores the claims and ID token, and records which Keycloak
   `sid` the session belongs to.

The browser only holds a session cookie. Tokens stay on the server.

### Why the second app asks for no password

The apps share nothing with each other. After the first login, Keycloak sets its own cookie on
`localhost:8080`. When another app redirects the browser there, Keycloak recognises the cookie
and returns a code immediately.

Each app still keeps its own session. Cookies ignore port numbers, so each app uses a different
cookie name (`onesso_app1` to `onesso_app4`) to stop them overwriting each other.

### Logout

```
App 2  POST /logout  → destroys its own session → redirects the browser to Keycloak logout
Keycloak             → ends the SSO session
                     → POSTs a signed logout_token to the apps' /backchannel-logout
Each app             → verifies it → deletes the sessions matching that sid
```

Keycloak's server calls the back-channel route, not the browser, so there is no cookie to
identify the user. `createSessionIndex()` therefore maps local session IDs to Keycloak's `sid`.

Anyone can POST to that URL, so `verifyLogoutToken()` checks the signature against Keycloak's
public keys, the issuer, the audience (this app), the token's age, and that it really is a logout
token.

### Limits before real use

- Sessions and the `sid` index are in memory. A restart loses them. Production needs a shared
  store such as Redis.
- Everything runs over plain HTTP, and cookies lack the `Secure` flag.
- The apps do not store or refresh access tokens, because they call no APIs.
- If a back-channel call does not reach an app, that app stays signed in until you sign out
  there or restart it.

### Watch it happen

Open the browser's Network tab with **Preserve log** on and sign in. You will see `/login` →
Keycloak `/auth` → `/callback?code=…` → `/`.
