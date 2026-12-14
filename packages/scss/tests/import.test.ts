import { compileString, NodePackageImporter } from 'sass';
import { expect, it } from 'vitest';

it('resolves the same Carlito stylesheet through root, CSS and weight imports', () => {
	const compile = (specifier: string) =>
		compileString(`@use ${specifier};`, {
			importers: [new NodePackageImporter(import.meta.dirname)],
		}).css;
	const root = compile("'pkg:@fontsource/carlito'");
	expect(root).toMatchSnapshot();
	for (const specifier of [
		"'pkg:@fontsource/carlito' as carlito",
		"'pkg:@fontsource/carlito/index.css'",
		"'pkg:@fontsource/carlito/index.css' as carlito",
		"'pkg:@fontsource/carlito/400.css' as carlito",
	]) {
		expect(compile(specifier), specifier).toBe(root);
	}
});
