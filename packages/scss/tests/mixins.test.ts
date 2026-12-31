import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import unicode from '@fontsource/noto-sans-jp/unicode.json' with {
	type: 'json',
};
import { compile, compileString, NodePackageImporter } from 'sass';
import { describe, expect, it } from 'vitest';

const mixins = "@use 'mixins' as *;";
const loadPaths = [path.join(import.meta.dirname, '../src')];

it('packs the Sass export and every stylesheet it loads', () => {
	const root = path.join(import.meta.dirname, '..');
	const {
		files,
		manifest,
	}: {
		files: { path: string }[];
		manifest: { exports: { '.': { sass: string } } };
	} = JSON.parse(
		execFileSync(
			'pnpm',
			['pack', '--dry-run', '--json', '--config.ignore-scripts=true'],
			{ cwd: root, encoding: 'utf8' },
		),
	);
	const entry = manifest.exports['.'].sass;
	const { loadedUrls } = compile(path.resolve(root, entry));
	const packed = files.map((file) => file.path);
	for (const url of loadedUrls) {
		expect(packed).toContain(
			path.relative(root, fileURLToPath(url)).replaceAll(path.sep, '/'),
		);
	}
});

const variableMetadata = (
	id: string,
	axes: string,
	defaultAxis: string,
	weights = '(400)',
) => `(
	id: ${id},
	family: 'Test Font',
	subsets: (latin),
	weights: ${weights},
	styles: (normal),
	axes: (${axes}),
	defaults: (weight: 400, style: normal, axis: ${defaultAxis}),
	unicode: (latin: (U+0000-00FF)),
)`;

const standardVariableMetadata = variableMetadata(
	'test-font',
	`
		ital: true,
		wdth: (min: 75, max: 100),
		wght: (min: 300, max: 800),`,
	'wght',
	'(300, 400, 800)',
);

const opticalVariableMetadata = variableMetadata(
	'optical-font',
	'opsz: (min: 16, max: 72)',
	'opsz',
);

const aggregateVariableMetadata = variableMetadata(
	'aggregate-font',
	`
		ital: true,
		opsz: true,
		wdth: (min: 75, max: 100),
		wght: (min: 300, max: 800),`,
	'wght',
	'(300, 400, 800)',
);

const compileSass = (family: string, params?: string[]) => {
	const metadata = `@use 'pkg:${family}/scss' as font;`;

	const options = ['$metadata: font.$metadata', ...(params ?? [])].join(', ');

	const res = compileString(`${metadata}${mixins}@include faces(${options})`, {
		loadPaths,
		importers: [new NodePackageImporter(import.meta.dirname)],
	});

	return res.css;
};

const compileMetadataSass = (metadata: string, axes: string) =>
	compileString(
		`${mixins}$fixture-metadata: ${metadata};
		@include faces($metadata: $fixture-metadata, $axes: ${axes}, $weights: all)`,
		{ loadPaths },
	).css;

describe('sass mixins', () => {
	it('keeps technology hints and source order on a single color face', () => {
		const { css } = compileString(
			`${mixins}
			@include faces((
				id: emoji, family: 'Emoji', defaults: (weight: 400, style: normal),
				subsets: (emoji,), weights: (400,), styles: (normal,),
				entrypoints: ('index.css': (0,)),
				faces: ((subset: emoji, weight: 400, style: normal, sources: (
					(filename: 'emoji.woff2', tech: 'color-COLRv1'),
					(filename: 'emoji-svg.woff2', tech: 'color-SVG'),
				)),),
			), $directory: 'fonts');
		`,
			{ loadPaths },
		);
		expect(css).toContain(
			'src: url("fonts/emoji.woff2") format("woff2") tech(color-COLRv1), url("fonts/emoji-svg.woff2") format("woff2") tech(color-SVG);',
		);
	});

	it('adds the content block to each selected face', () => {
		const { css } = compileString(
			`${mixins}
			@use 'pkg:@fontsource/carlito/scss' as font;
			$adjust: 105%;
			@include faces(font.$metadata, $weights: (400, 700), $subsets: latin) {
				size-adjust: $adjust;
			}`,
			{ loadPaths, importers: [new NodePackageImporter(import.meta.dirname)] },
		);
		const rules = css.match(/@font-face\s*\{[^}]+\}/g) ?? [];
		expect(rules).toHaveLength(2);
		for (const rule of rules) {
			expect(rule).toContain('size-adjust: 105%');
		}
	});

	it('rejects unknown variable axes before building filenames', () => {
		expect(() =>
			compileSass('@fontsource-variable/recursive', ['$axes: fake']),
		).toThrow('fake');
	});

	it('rejects unavailable static choices before emitting broken URLs', () => {
		const font = '@fontsource/carlito';
		expect(() => compileSass(font, ['$weights: 900'])).toThrow('900');
		expect(() => compileSass(font, ['$subsets: nonexistent'])).toThrow(
			'nonexistent',
		);
	});

	it('should compile sass for non unicode range font successfully', () => {
		expect(compileSass('@fontsource/carlito')).toMatchSnapshot();
	});

	it('selects the numbered Japanese slices and the named Latin face from the complete stylesheet', () => {
		const id = '@fontsource/noto-sans-jp';
		const css = compileSass(id);
		const japanese = compileSass(id, ['$subsets: japanese']);
		const latin = compileSass(id, ['$subsets: latin']);
		expect(japanese.match(/@font-face/g)).toHaveLength(120);
		expect(latin).toMatchSnapshot();
		expect(css).toContain(`${japanese}\n${latin}`);

		// Check every slice against the package's own ranges, not a copy of the entire font map.
		const slices = Array.from({ length: 120 }, (_, index) => index);
		const subsets = ['cyrillic', ...slices, 'latin', 'latin-ext', 'vietnamese'];
		const ranges: Record<string, string> = unicode;
		const rules = css.match(/@font-face\s*\{[^}]+\}/g) ?? [];
		expect(rules).toHaveLength(subsets.length);
		for (const [index, subset] of subsets.entries()) {
			const key = typeof subset === 'number' ? `[${subset}]` : subset;
			const file = `@fontsource/noto-sans-jp/files/noto-sans-jp-${subset}-400-normal`;
			const range = ranges[key];
			expect.assert(range !== undefined);
			expect(rules[index]).toContain(
				`unicode-range: ${range.replaceAll(',', ', ')};`,
			);
			expect(rules[index]).toContain(
				`src: url("${file}.woff2") format("woff2"), url("${file}.woff") format("woff");`,
			);
		}
	});

	it('should compile sass for variable font successfully', () => {
		expect(
			compileSass('@fontsource-variable/recursive', ['$subsets: latin']),
		).toMatchSnapshot();
	});

	it('uses the available width bundle for equivalent axis selections', () => {
		const width = compileMetadataSass(standardVariableMetadata, 'wdth');
		expect(width).toMatchSnapshot();
		for (const axes of ['all', 'full', '(wdth, wght)']) {
			expect(compileMetadataSass(standardVariableMetadata, axes), axes).toBe(
				width,
			);
		}
		expect(
			compileMetadataSass(standardVariableMetadata, 'standard'),
		).toMatchSnapshot();
	});

	it('should use the default weight for a variable font without wght', () => {
		expect(
			compileMetadataSass(opticalVariableMetadata, 'all'),
		).toMatchSnapshot();
	});

	it('should use the standard bundle for multiple standard axes', () => {
		expect(
			compileMetadataSass(aggregateVariableMetadata, 'all'),
		).toMatchSnapshot();
	});

	it('should keep the full bundle for custom axes', () => {
		expect(
			compileSass('@fontsource-variable/recursive', [
				'$subsets: latin',
				'$axes: all',
			]),
		).toMatchSnapshot();
	});
});
