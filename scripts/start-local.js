import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, closeSync } from 'node:fs';
import { createConnection } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

function listening(port) {
  return new Promise((resolve) => {
    const socket = createConnection({ host: '127.0.0.1', port });
    function finish(ok) {
      socket.destroy();
      resolve(ok);
    }
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.setTimeout(1500, () => finish(false));
  });
}

async function start(name, port, args) {
  if (!(await listening(port))) {
    const log = openSync('.local/' + name + '.log', 'a');
    const child = spawn(process.execPath, args, {
      detached: true,
      windowsHide: true,
      stdio: ['ignore', log, log],
    });
    closeSync(log);
    child.unref();
  }
  const base = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 30; i++) {
    try {
      const health = await fetch(base + '/api/health', { signal: AbortSignal.timeout(2500) });
      if (health.ok && (await health.json()).status === 'ok') {
        console.log(name + ' ready on port ' + port);
        return;
      }
    } catch {
      // The listener or its upstream database may still be starting.
    }
    await delay(500);
  }
  throw Error('Check port ' + port + ' and .local/' + name + '.log');
}

async function main() {
  if (!process.loadEnvFile || !existsSync('.env') || !existsSync('web/.next/BUILD_ID')) {
    throw Error('Use Node 22.12+ and complete the native setup and npm run build first.');
  }
  process.loadEnvFile();
  const db = new URL(process.env.DATABASE_URL);
  const api = new URL(process.env.API_ORIGIN || 'http://127.0.0.1:4000');
  const port = Number(process.env.PORT || 4000);
  if (!['127.0.0.1', 'localhost'].includes(api.hostname) || Number(api.port) !== port) {
    throw Error('Use a local API_ORIGIN matching PORT.');
  }
  mkdirSync('.local', { recursive: true });
  const pg = '.local/tools/node_modules/@embedded-postgres/windows-x64/native/bin/pg_ctl.exe';
  if (
    db.hostname === '127.0.0.1' &&
    db.port === '55439' &&
    existsSync(pg) &&
    existsSync('.local/pgdata/PG_VERSION') &&
    !(await listening(55439))
  ) {
    execFileSync(
      pg,
      [
        '-D',
        '.local/pgdata',
        '-l',
        '.local/postgres.log',
        '-o',
        '-h 127.0.0.1 -p 55439',
        '-w',
        'start',
      ],
      { windowsHide: true, stdio: 'inherit' },
    );
  }
  await start('api', port, ['api/server.js']);
  await start('web', 3000, [
    'node_modules/next/dist/bin/next',
    'start',
    'web',
    '-H',
    '127.0.0.1',
    '-p',
    '3000',
  ]);
  console.log('StayHub ready at http://localhost:3000');
}

main().catch((e) => {
  console.error(
    e.code === 'ERR_INVALID_URL' ? 'Check DATABASE_URL and API_ORIGIN in .env.' : e.message,
  );
  process.exitCode = 1;
});
