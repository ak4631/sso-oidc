import { randomBytes } from 'node:crypto';
import express from 'express';
import session from 'express-session';
import { createSessionIndex, verifyLogoutToken } from './backchannel.js';
import { createOidc } from './oidc.js';
import { errorPage, homePage } from './views.js';

const promisify = (fn) => new Promise((resolve, reject) => {
  fn((error) => (error ? reject(error) : resolve()));
});

/** Builds one Express app that signs in through its own Keycloak client. */
export function createApp(app, apps) {
  const server = express();
  const store = new session.MemoryStore();
  const index = createSessionIndex();
  const oidc = createOidc(app);

  // Keycloak posts here directly (no cookies), so it sits before the session middleware.
  server.post('/backchannel-logout', express.urlencoded({ extended: false }), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const claims = await verifyLogoutToken(req.body?.logout_token ?? '', {
        keys: await oidc.keys(),
        issuer: app.issuer,
        clientId: app.clientId,
      });
      const matches = index.take(claims);
      await Promise.all(matches.map((id) => promisify((done) => store.destroy(id, done))));
      console.log(`[${app.id}] back-channel logout ended ${matches.length} session(s)`);
      res.sendStatus(200);
    } catch (error) {
      console.error(`[${app.id}] rejected back-channel logout: ${error.message}`);
      res.sendStatus(400);
    }
  });

  server.use(session({
    // Cookies ignore ports, so each localhost app needs its own cookie name.
    name: `onesso_${app.id}`,
    secret: randomBytes(32).toString('hex'),
    store,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax' },
  }));

  server.get('/', (req, res) => {
    res.send(homePage(app, apps, req.session.claims));
  });

  server.get('/login', async (req, res) => {
    if (!app.clientSecret) return res.redirect('/');
    const { url, checks } = await oidc.startLogin();
    req.session.checks = checks;
    res.redirect(url);
  });

  server.get('/callback', async (req, res) => {
    const { checks } = req.session;
    if (!checks) return res.redirect('/');
    const { claims, idToken } = await oidc.finishLogin(req.originalUrl, checks);
    // New session id after login to prevent session fixation.
    await promisify((done) => req.session.regenerate(done));
    req.session.claims = claims;
    req.session.idToken = idToken;
    index.add(req.sessionID, claims);
    res.redirect('/');
  });

  server.post('/logout', async (req, res) => {
    const { idToken } = req.session;
    if (!idToken) return res.redirect('/');
    const url = await oidc.logoutUrl(idToken);
    index.remove(req.sessionID);
    await promisify((done) => req.session.destroy(done));
    res.clearCookie(`onesso_${app.id}`);
    res.redirect(url);
  });

  server.use((error, req, res, _next) => {
    const detail = error.error_description || error.cause?.message || error.message;
    console.error(`[${app.id}] ${req.path}: ${detail}`);
    res.status(500).send(errorPage(app, apps, detail));
  });

  return server;
}
