export type Specimen = (typeof specimens)[number];
export const specimens = [
	{ group: 'color', id: 'noto-color-emoji', text: '😀👩🏽‍💻🇯🇵❤️🏳️‍🌈' },
	{ group: 'color', id: 'bungee-spice', text: 'SPICE!' },
	{ group: 'color', id: 'nabla', text: 'Nabla' },
	{ group: 'color', id: 'foldit', text: 'Foldit', variable: true },
	// A longer string masks lost weight interpolation in the C.
	{ group: 'axes', id: 'recursive', text: 'C', variable: true },
	{ group: 'axes', id: 'piazzolla', text: 'Optical 14', variable: true },
	{ group: 'axes', id: 'source-serif-4', text: 'Optical 14' },
	{ group: 'marks', id: 'geist', text: 'ế', variable: true },
	{ group: 'marks', id: 'inter', text: 'ệ'.normalize('NFD'), variable: true },
	{ group: 'slices', id: 'noto-sans-jp', text: 'It’s 123!', variable: true },
	{ group: 'symbols', id: 'material-icons', text: 'home' },
	{ group: 'symbols', id: 'wavefont', text: 'acegikmoqsuwy', variable: true },
	{ group: 'outlines', id: 'tunel', text: 'Tunel ĀČŠ', variable: true },
];

// Shared processors affect more than their names suggest (e.g. color inspection
// also checks empty outlines). Narrow only changes to individual families.
export function affected(paths: string[]) {
	const ids = new Set<string>();
	for (const path of paths) {
		if (
			/^packages\/(core|distribution|formats|packager|providers|registry|sanitizer|scss|testing|verifier)\//.test(
				path,
			) ||
			path.startsWith('registry/data/subsets/') ||
			[
				'.node-version',
				'mise.toml',
				'pnpm-workspace.yaml',
				'pnpm-lock.yaml',
				'.github/workflows/verify-fonts.yml',
			].includes(path)
		) {
			return specimens;
		}
		if (path.startsWith('registry/data/families/')) {
			ids.add(path.split('/')[4]);
		}
	}
	return specimens.filter((s) => ids.has(s.id));
}
