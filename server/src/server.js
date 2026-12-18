import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { app } from './app.js';

async function startServer() {
  await connectDB();
  app.listen(env.PORT, () => {
    console.log(`Server listening on port ${env.PORT} (${env.NODE_ENV})`);
  });
}

startServer().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
