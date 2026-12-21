import { parseStagingEnv } from '@saasflix/config';

import { closePostgresPool } from '../db';
import { migrateStagingDatabase } from '../migrations';

try {
  parseStagingEnv(process.env);
  await migrateStagingDatabase();
  console.log('staging migration ok');
} finally {
  await closePostgresPool();
}

