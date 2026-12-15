import express from 'express';
import helmet from 'helmet';
import cookies from 'cookie-parser';
import swagger from 'swagger-ui-express';
import { ZodError } from 'zod';
import { authRoutes } from './auth.js';
import { catalogRoutes } from './catalog.js';
import { directoryRoutes } from './directory.js';
import { tripRoutes } from './trips.js';
import { paymentRoutes } from './payments.js';
import { adminRoutes } from './admin.js';
import { db, origin, Problem } from './config.js';
import { spec } from './openapi.js';
export const app = express();
app.disable('x-powered-by');
app.use(helmet(), express.json({ limit: '64kb' }), cookies());
const r = express.Router();
r.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (
    !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
    req.get('origin') &&
    req.get('origin') !== origin
  )
    return res.status(403).json({ error: 'Origin denied' });
  if (!['GET', 'HEAD', 'OPTIONS', 'DELETE'].includes(req.method) && !req.is('application/json'))
    return res.status(415).json({ error: 'Send application/json' });
  next();
});
r.get('/health', async (req, res) => {
  await db.$queryRaw`SELECT 1`;
  res.json({ status: 'ok' });
});
r.get('/openapi.json', (req, res) => res.json(spec));
const docsHtml = swagger.generateHTML(spec).replace('<head>', '<head><base href="/api/docs/">');
r.get('/docs', (req, res) => res.type('html').send(docsHtml));
r.use('/docs', swagger.serveFiles(spec));
authRoutes(r);
catalogRoutes(r);
directoryRoutes(r);
tripRoutes(r);
paymentRoutes(r);
adminRoutes(r);
app.use('/api', r);
app.use((req, res) => res.status(404).json({ error: 'Route not found' }));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof ZodError)
    return res.status(400).json({
      error: err.issues
        .map((i) => [i.path.join('.'), i.message].filter(Boolean).join(' — '))
        .join(', '),
    });
  if (err.code === 'P2002')
    return res.status(409).json({ error: 'This email, room night or record is already in use' });
  if (['P2003', 'P2025'].includes(err.code))
    return res.status(404).json({ error: 'Referenced record not found' });
  if (
    err instanceof Problem ||
    err.type === 'entity.parse.failed' ||
    err.type === 'entity.too.large'
  )
    return res
      .status(err.status || 400)
      .json({ error: err instanceof Problem ? err.message : 'Invalid request body' });
  console.error('API failure', err.name, err.code || '', req.method, req.path);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});
