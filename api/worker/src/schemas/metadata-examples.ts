export const abel = {
	id: 'abel',
	family: 'Abel',
	subsets: ['latin'],
	weights: [400],
	styles: ['normal' as const],
	defSubset: 'latin',
	variable: false,
	lastModified: '2024-01-01',
	category: 'sans-serif' as const,
	license: 'OFL-1.1',
	type: 'google' as const,
};

export const abelDetail = {
	...abel,
	version: 'v12',
	source: 'https://fonts.google.com/specimen/Abel',
	npmVersion: '6.0.0',
	packages: { static: '6.0.0' },
	unicodeRange: { latin: 'U+0000-00FF' },
	variants: {
		400: {
			normal: {
				latin: {
					url: {
						woff2:
							'https://cdn.jsdelivr.net/fontsource/fonts/abel@6.0.0/latin-400-normal.woff2',
					},
				},
			},
		},
	},
};

export const recursive = {
	family: 'Recursive',
	axes: {
		CASL: { default: '0', min: '0', max: '1', step: '0.01' },
		CRSV: { default: '0.5', min: '0', max: '1', step: '0.1' },
		MONO: { default: '0', min: '0', max: '1', step: '0.01' },
		slnt: { default: '0', min: '-15', max: '0', step: '1' },
		wght: { default: '300', min: '300', max: '1000', step: '1' },
	},
};

export const recursiveStats = {
	static: {
		npmDownloadMonthly: 5,
		npmDownloadTotal: 50,
		jsDelivrHitsMonthly: 10,
		jsDelivrHitsTotal: 100,
	},
	variable: {
		npmDownloadMonthly: 10,
		npmDownloadTotal: 100,
		jsDelivrHitsMonthly: 20,
		jsDelivrHitsTotal: 200,
	},
	total: {
		npmDownloadMonthly: 15,
		npmDownloadTotal: 150,
		jsDelivrHitsMonthly: 30,
		jsDelivrHitsTotal: 300,
	},
};

export const resolvedPackages = [
	{
		id: 'abel',
		packageName: '@fontsource/abel',
		packageVersion: '6.0.0',
		fontFamily: 'Abel',
		versions: { static: '6.0.0' },
	},
	{
		id: 'recursive',
		packageName: '@fontsource-variable/recursive',
		packageVersion: '6.0.0',
		fontFamily: 'Recursive Variable',
		versions: { static: '6.0.0', variable: '6.0.0' },
	},
];

export const weightAxis = {
	wght: {
		name: 'Weight',
		description: 'Weight axis',
		min: 1,
		max: 1000,
		default: 400,
		precision: 0,
	},
};
