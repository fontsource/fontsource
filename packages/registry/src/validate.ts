import { consola } from 'consola';

import { registryData } from './data.ts';
import { validateRegistry } from './families/validator.ts';

const logger = consola.withTag('registry');
logger.start('Validating registry');
await validateRegistry(registryData);
logger.success('Registry is valid');
