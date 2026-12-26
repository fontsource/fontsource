import { getConsoleSink, getJsonLinesFormatter } from '@logtape/logtape';

import { configureLogger } from './logger.ts';
export const logger = configureLogger(
	getConsoleSink({
		formatter: getJsonLinesFormatter({ properties: 'flatten' }),
	}),
);
