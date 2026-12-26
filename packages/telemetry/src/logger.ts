import {
	configureSync,
	getConfig,
	getLogger,
	type Sink,
} from '@logtape/logtape';

import { safeErrorType } from './index.ts';

// Restrict application records to searchable scalar fields. No raw errors or payloads.
type Fields = Record<string, string | number | boolean | undefined> & {
	operation: string;
};

export function configureLogger(
	sink: Sink,
	report?: (error: Error, fields: Fields) => void,
) {
	// LogTape configuration is process-wide and survives module reloads.
	if (!getConfig()) {
		configureSync({
			sinks: { output: sink },
			loggers: [
				{ category: ['fontsource'], lowestLevel: 'info', sinks: ['output'] },
				{ category: ['logtape', 'meta'], sinks: [] },
			],
		});
	}
	const log = getLogger('fontsource');
	return {
		info: (message: string, fields: Fields) => log.info(message, fields),
		warn: (message: string, fields: Fields) => log.warn(message, fields),
		error(error: unknown, fields: Fields) {
			const message = `Operation failed: ${fields.operation}`;
			const properties = { ...fields, errorType: safeErrorType(error) };
			log.error(message, properties);
			// Never send the original message, stack, or nested causes.
			report?.(new Error(message), properties);
		},
	};
}
