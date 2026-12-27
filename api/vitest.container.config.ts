import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		env: {
			R2_S3_ENDPOINT: 'https://r2.test',
			FONTS_BUCKET_NAME: 'fonts',
			R2_ACCESS_KEY_ID: 'test',
			R2_SECRET_ACCESS_KEY: 'test',
		},
		coverage: {
			provider: 'v8',
			reportsDirectory: './coverage/container',
			include: ['container/**/*.ts'],
			exclude: ['container/**/*.d.ts', 'container/tests/**'],
		},
		include: ['container/**/*.test.ts'],
	},
});
