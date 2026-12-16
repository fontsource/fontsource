import type { Command } from 'commander';

// Commander otherwise consumes the next flag as a missing option value.
export function checkOptionValues(_: Command, command: Command) {
	for (const [key, value] of Object.entries(command.opts())) {
		if (typeof value === 'string' && value.startsWith('-')) {
			const option = command.options.find(
				(item) => item.attributeName() === key,
			);
			command.error(
				`Expected a value for ${option?.long ?? key}, got ${value}`,
			);
		}
	}
}
