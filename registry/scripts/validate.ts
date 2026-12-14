import { join } from 'node:path';

import { consola } from 'consola';

import { validateRegistry } from './validator.ts';

const logger = consola.withTag('registry');
logger.start('Validating registry');
await validateRegistry(join(import.meta.dirname, '..', 'data'));
logger.success('Registry is valid');
