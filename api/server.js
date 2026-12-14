import { app } from './app.js';
import { db } from './config.js';
import { expireHolds } from './booking.js';
const port = Number(process.env.PORT || 4000);
const server = app.listen(port, () => console.log('StayHub API listening on port ' + port));
const timer = setInterval(
  () => expireHolds().catch(() => console.error('Reservation expiry sweep failed')),
  60000,
);
timer.unref();
function stop() {
  clearInterval(timer);
  server.close(async () => {
    await db.$disconnect();
    process.exit(0);
  });
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
