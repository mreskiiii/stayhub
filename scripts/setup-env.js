import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
const file = '.env';
let content = fs.readFileSync(fs.existsSync(file) ? file : '.env.example', 'utf8');
for (const key of ['JWT_SECRET', 'DEMO_PASSWORD', 'POSTGRES_PASSWORD']) {
  if (!new RegExp('^' + key + '=', 'm').test(content)) content += '\n' + key + '=\n';
  content = content.replace(
    new RegExp('^' + key + '=[ \\t]*\\r?$', 'm'),
    key + '=' + randomBytes(32).toString('base64url'),
  );
}
const databasePassword = content.match(/^POSTGRES_PASSWORD=(.+)$/m)[1].trim();
content = content.replace(
  /^DATABASE_URL=[ \t]*\r?$/m,
  'DATABASE_URL=postgresql://stayhub:' +
    encodeURIComponent(databasePassword) +
    '@localhost:5432/stayhub',
);
fs.writeFileSync(file, content, { mode: 0o600 });
console.log('Local configuration ready. Demo passwords are stored in .env.');
