import { openPostgres } from '@ltt/db-kit';
import { outboxIntegration } from './outbox-suite.js';

outboxIntegration(openPostgres);
