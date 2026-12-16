import { Command } from 'commander';

import { artifactCommands } from './maintain/artifacts.ts';
import { packageCommands } from './maintain/packages.ts';
import { registryCommands } from './maintain/registry.ts';
import { searchCommands } from './maintain/search.ts';
import { checkOptionValues } from './options.ts';

const program = new Command('pnpm maintain')
	.description('Maintain the Fontsource catalog from a repository checkout')
	.hook('preAction', checkOptionValues)
	.showHelpAfterError();

registryCommands(program.command('registry'));
artifactCommands(program.command('artifacts'));
searchCommands(program.command('search'));
packageCommands(program.command('packages'));

try {
	await program.parseAsync();
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
}
