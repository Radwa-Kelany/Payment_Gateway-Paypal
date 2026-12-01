import { app } from './app';
import { env } from './config/env';
import { prisma } from './db/prisma';
import { checkAuthorizationExpiry } from './jobs/authExpiry.job';
import { reconcile } from './jobs/reconcile.job';

const timer = setInterval(() => reconcile().catch(console.error), 2 * 60_000);
const expiryTimer = setInterval(() => checkAuthorizationExpiry().catch(console.error), 60 * 60_000); // hourly
checkAuthorizationExpiry().catch(console.error); // once at startup


const server = app.listen(env.port, () => {
  console.log(`Server running on http://localhost:${env.port} (PayPal ${env.paypal.mode})`);
});

process.on('SIGINT', async () => {
  clearInterval(timer);
  clearInterval(expiryTimer);
  server.close();
  await prisma.$disconnect();
  process.exit(0);
});