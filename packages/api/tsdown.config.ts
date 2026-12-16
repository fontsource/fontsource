import { defineConfig } from 'tsdown';

export default defineConfig({
	platform: 'neutral',
	dts: true,
	attw: { profile: 'esm-only', level: 'error' },
});
