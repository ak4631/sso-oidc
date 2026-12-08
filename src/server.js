import { createApp } from './app.js';
import { loadApps } from './config.js';

const apps = loadApps();

for (const app of apps) {
  createApp(app, apps).listen(app.port, '127.0.0.1', (error) => {
    if (error) throw error;
    const status = app.clientSecret ? 'ready' : 'waiting for client secret';
    console.log(`${app.name}  ${app.baseUrl}  client=${app.clientId}  (${status})`);
  });
}
