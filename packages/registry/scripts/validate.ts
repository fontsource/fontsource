import { logger } from '@fontsource-utils/telemetry/logger';

import { validateRegistry } from '../src/families/validator.ts';

await validateRegistry(process.argv[2]);
logger.info('Registry is valid', { operation: 'registry.validate' });
