import { fileURLToPath } from 'node:url';

import { defineConfig } from 'tsdown';

const data = import.meta.resolve('@fontsource-utils/registry/submission-data');

export default defineConfig({
	entry: { cli: 'src/cli.ts' },
	format: 'esm',
	plugins: [
		{
			name: 'offline-submissions',
			async load(id) {
				if (id === fileURLToPath(data)) {
					const { default: snapshot } = await import(data);
					return { code: JSON.stringify(snapshot), moduleType: 'json' };
				}
				return undefined;
			},
		},
	],
	target: 'node24',
	// Keep registry storage and publishing clients out of the public CLI.
	deps: {
		onlyBundle: ['commander', 'fastq', 'fflate', 'ky', 'reusify', 'smol-toml'],
	},
});
