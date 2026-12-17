import {
	bindings,
	defineConfig,
	defineContainer,
	exports,
	triggers,
} from 'cf/config';

// Keep the application name previously derived from the Worker and class names.
const builder = defineContainer({
	name: 'fontsource-api-artifactbuilder',
	image: { dockerfile: './container/Dockerfile', buildContext: '..' },
	instanceType: 'standard-1',
	maxInstances: 150,
});

export default defineConfig({
	containers: [builder],
	worker: {
		name: 'fontsource-api',
		compatibilityDate: '2026-05-10',
		compatibilityFlags: ['nodejs_compat'],
		entrypoint: 'worker/src/index.ts',
		placement: {
			mode: 'smart',
		},
		cache: {
			enabled: true,
		},
		observability: {
			enabled: true,
			headSamplingRate: 1,
			logs: {
				enabled: true,
				invocationLogs: false,
			},
		},
		triggers: [
			triggers.scheduled({
				schedule: '0 */3 * * *',
			}),
			triggers.scheduled({
				schedule: '15 0 * * *',
			}),
			triggers.queue({
				maxBatchSize: 1,
				maxConcurrency: 1,
				name: 'fontsource-stats',
				retryDelay: 3600,
			}),
		],
		env: {
			FONTS_BUCKET_NAME: bindings.text('fontsource-artifacts'),
			STATS: bindings.d1({
				name: 'fontsource-stats',
				id: '6ef70249-202b-419f-8cf5-979afe45ad7b',
			}),
			METADATA: bindings.kv({
				id: '49e9d329349446cf948f84af9828914f',
			}),
			FONTS: bindings.r2({
				name: 'fontsource-artifacts',
			}),
			REGISTRY: bindings.r2({
				name: 'fontsource-registry',
			}),
			STATS_QUEUE: bindings.queue({
				name: 'fontsource-stats',
			}),
			ARTIFACT_BUILDER: bindings.durableObject({
				worker: 'fontsource-api',
				exportName: 'ArtifactBuilder',
			}),
		},
		exports: {
			ArtifactBuilder: exports.durableObject({
				storage: 'sqlite',
				container: builder,
			}),
		},
	},
});
