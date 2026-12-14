import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.loadEnvFile &&
  (() => {
    try {
      process.loadEnvFile(path.join(root, '.env'));
    } catch {}
  })();
export default {
  poweredByHeader: false,
  devIndicators: false,
  turbopack: { root },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: (process.env.API_ORIGIN || 'http://127.0.0.1:4000') + '/api/:path*',
      },
    ];
  },
};
