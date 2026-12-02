import { openPostgres } from '@ltt/db-kit';
import { settingsIntegration } from './settings-suite.js';

settingsIntegration(openPostgres);
