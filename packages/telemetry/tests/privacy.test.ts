import assert from 'node:assert/strict';
import { test as it } from 'node:test';

import { safeErrorType } from '../src/index.ts';

it('reports the built-in type, never caller-controlled error details', () => {
	const error = new TypeError('private font name', {
		cause: new Error('upstream body'),
	});
	error.name = 'sensitive file path';
	assert.equal(safeErrorType(error), 'TypeError');
	assert.equal(safeErrorType({ name: 'user input' }), 'unknown');
});
