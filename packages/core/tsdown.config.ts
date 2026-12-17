import { defineConfig } from 'tsdown';

export default defineConfig([
	{
		entry: [
			'./src/index.ts',
			'./src/css/index.ts',
			'./src/inspection/index.ts',
			'./src/variable.ts',
		],
		platform: 'neutral',
		dts: true,
	},
]);
