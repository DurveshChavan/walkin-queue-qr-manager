import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { app } from './app.js';

async function startServer(): Promise<void> {
  await connectDB();
  console.log('Connected to MongoDB');

  app.listen(env.PORT, () => {
    console.log(`Server listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });
}

startServer().catch((err: unknown) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
