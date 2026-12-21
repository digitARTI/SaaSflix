import { parseStagingEnv } from '@saasflix/config';

import { seedStagingUsers } from '../auth';
import { closePostgresPool } from '../db';

try {
  const config = parseStagingEnv(process.env);
  await seedStagingUsers(config);
  console.log('staging seed ok');
} finally {
  await closePostgresPool();
}

