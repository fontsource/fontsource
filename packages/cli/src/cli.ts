#!/usr/bin/env node
import { cli } from './commands.ts';

try {
	const result = await cli(...process.argv.slice(2));
	console.log(
		typeof result === 'string' ? result : JSON.stringify(result, null, 2),
	);
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
}
