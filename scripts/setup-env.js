// Creates config/apps.env with a random admin password. Never overwrites an existing file.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const target = new URL('../config/apps.env', import.meta.url);
const example = new URL('../config/apps.env.example', import.meta.url);

if (existsSync(target)) {
  console.log('config/apps.env already exists, leaving it as is.');
} else {
  const password = randomBytes(12).toString('base64url');
  const content = readFileSync(example, 'utf8').replace(
    'KEYCLOAK_ADMIN_PASSWORD=',
    `KEYCLOAK_ADMIN_PASSWORD=${password}`,
  );
  writeFileSync(target, content, { mode: 0o600 });
  console.log('Created config/apps.env. Your Keycloak admin password is inside it.');
}
