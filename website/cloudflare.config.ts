import { workerObservability } from '@fontsource-utils/telemetry/observability';
import { bindings, defineConfig } from 'cf/config';

export default defineConfig(({ isPreview }) => ({
	worker: {
		name: 'fontsource-website',
		compatibilityDate: '2026-12-24',
		entrypoint: './workers/app.ts',
		workersDev: true,
		observability: workerObservability,
		placement: {
			mode: 'smart',
		},
		cache: {
			enabled: true,
		},
		assets: {
			htmlHandling: 'drop-trailing-slash',
			runWorkerFirst: ['/resources/*'],
		},
		env: isPreview
			? { ASSETS: bindings.assets() }
			: {
					NEWSLETTER_LIMIT: bindings.rateLimit({
						namespace: '628104',
						simple: { limit: 5, period: 60 },
					}),
					ALGOLIA: bindings.kv({
						id: '1705b67984ae42a29a2c7cb8102ff730',
					}),
					API: bindings.worker({
						worker: 'fontsource-api',
					}),
					ASSETS: bindings.assets(),
				},
	},
}));
