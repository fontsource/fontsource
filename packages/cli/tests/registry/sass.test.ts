import { compileString } from 'sass';
import { expect, it } from 'vitest';

import { packageSass } from '../../../packager/src/render/sass';

it.each([false, true])(
	'exposes the emitted font filename to Sass',
	(variable) => {
		const filename = variable
			? 'files/test-full-MONO-normal.woff2'
			: 'files/test-latin-700-italic.woff2';
		const metadata = packageSass(
			'test',
			'Test',
			{
				fonts: [],
				css: [],
				entrypoints: { 'index.css': [0] },
				faces: [
					{
						subset: 'latin',
						weight: variable ? '100 900' : 700,
						style: 'italic',
						sliceIndex: 0,
						unicodeRange: 'U+41',
						isVariable: variable,
						sources: [{ filename, format: 'woff2' }],
					},
				],
			},
			variable,
		);
		const css = compileString(`
		@use 'sass:list';
		@use 'sass:map';
		${metadata}
		$face: list.nth(map.get($metadata, faces), 1);
		$source: list.nth(map.get($face, sources), 1);
		@font-face { src: url('#{map.get($source, filename)}'); }
	`).css;
		expect(css).toContain(`url("${filename}")`);
	},
);
