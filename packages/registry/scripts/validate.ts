import { validateRegistry } from '../src/families/validator.ts';

await validateRegistry(process.argv[2]);
console.log('Registry is valid');
