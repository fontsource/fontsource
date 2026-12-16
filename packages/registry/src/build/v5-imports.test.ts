import { expect, it } from 'vitest';

import { withLegacyImports } from './v5-imports.ts';

it('keeps historical imports without inventing subsets or missing weights', () => {
	const entries = {
		'full.css': [0, 1],
		'full-400.css': [0],
		'full-700.css': [1],
		'full-400-italic.css': [2],
	};
	const aliases = withLegacyImports('0xproto', 'static', entries);
	expect(aliases).toEqual({
		...entries,
		'latin.css': [0, 1],
		'latin-400.css': [0],
		'latin-700.css': [1],
		'latin-400-italic.css': [2],
	});
	expect(withLegacyImports('0xproto', 'static', aliases)).toEqual(aliases);
	expect(withLegacyImports('new-family', 'static', entries)).toEqual(entries);
	expect(withLegacyImports('0xproto', 'variable', entries)).toEqual(entries);
});

it('retains slice order, separates styles and prefers native entrypoints', () => {
	const files = { '400.css': [2, 1], '400-italic.css': [3, 0] };
	const aliases = withLegacyImports('fanwood-text', 'static', files);
	expect(aliases['latin-ext-400.css']).toEqual([2, 1]);
	expect(aliases['latin-ext-italic.css']).toEqual([3, 0]);
	const native = { ...files, 'latin-ext.css': [1] };
	expect(withLegacyImports('fanwood-text', 'static', native)).toEqual(native);
});

it('keeps both styles in the former Pass A38 bundles', () => {
	const files = { 'wght.css': [1], 'wght-italic.css': [0] };
	const result = withLegacyImports('pass-a38', 'variable', files);
	expect(result['ital.css']).toEqual([1, 0]);
	expect(result['standard.css']).toEqual([1, 0]);
	expect(withLegacyImports('pass-a38', 'variable', result)).toEqual(result);
});
