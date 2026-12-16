import { Command } from 'commander';

import { checkOptionValues } from '../options.ts';

export async function run(name: string, configure: (command: Command) => void) {
	const program = new Command(`pnpm fonts:${name}`)
		.hook('preAction', checkOptionValues)
		.showHelpAfterError();
	configure(program);
	try {
		await program.parseAsync();
	} catch (error) {
		console.error(error instanceof Error ? error.message : error);
		process.exitCode = 1;
	}
}
