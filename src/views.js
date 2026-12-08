const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const COLORS = { app1: '#1d4ed8', app2: '#047857', app3: '#b45309', app4: '#7e22ce' };
const SHOWN_CLAIMS = ['preferred_username', 'name', 'email', 'sub', 'sid', 'iss', 'azp'];

export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ESCAPES[char]);

function page(app, apps, body) {
  const links = apps
    .map((other) => `<a href="${other.baseUrl}/">${other.name} :${other.port}</a>`)
    .join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${app.name}</title>
<style>
  body { font: 16px/1.5 system-ui, sans-serif; margin: 0; color: #111; background: #fff; }
  header { background: ${COLORS[app.id]}; color: #fff; padding: 20px 24px; }
  header h1 { margin: 0; font-size: 22px; }
  main { padding: 24px; max-width: 760px; }
  nav { display: flex; gap: 16px; flex-wrap: wrap; margin-top: 32px; }
  button, .button { background: ${COLORS[app.id]}; color: #fff; border: 0; border-radius: 6px;
    padding: 10px 18px; font: inherit; cursor: pointer; text-decoration: none; display: inline-block; }
  table { border-collapse: collapse; width: 100%; margin: 16px 0; }
  td { border: 1px solid #ddd; padding: 6px 10px; word-break: break-all; }
  code { background: #f3f4f6; padding: 2px 5px; border-radius: 4px; }
</style>
</head>
<body>
<header><h1>${app.name} &middot; localhost:${app.port}</h1></header>
<main>${body}<nav>${links}</nav></main>
</body>
</html>`;
}

export function homePage(app, apps, claims) {
  if (!app.clientSecret) {
    const number = app.id.slice(3);
    return page(app, apps, `<p><strong>Not connected to Keycloak yet.</strong></p>
      <p>Create the client <code>${escapeHtml(app.clientId)}</code>, put its secret in
      <code>APP${number}_CLIENT_SECRET</code> in <code>config/apps.env</code>, then restart.</p>`);
  }
  if (!claims) {
    return page(app, apps, `<p>You are signed out.</p>
      <a class="button" href="/login">Sign in with One SSO</a>`);
  }
  const rows = SHOWN_CLAIMS.filter((key) => claims[key] !== undefined)
    .map((key) => `<tr><td>${key}</td><td>${escapeHtml(claims[key])}</td></tr>`)
    .join('');
  return page(app, apps, `<p>You are signed in.</p><table>${rows}</table>
    <form method="post" action="/logout"><button>Sign out everywhere</button></form>`);
}

export function errorPage(app, apps, message) {
  return page(app, apps, `<p><strong>Something went wrong.</strong></p>
    <p><code>${escapeHtml(message)}</code></p><a class="button" href="/">Back</a>`);
}
