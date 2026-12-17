import { execFileSync } from 'node:child_process';

if (process.env.POSTHOG_API_KEY) {
	// Process the final build, including Vite's separately emitted worker assets.
	execFileSync(
		'hog',
		[
			'error-tracking',
			'process',
			'.cloudflare/output',
			'--kind',
			'js',
			'--release-name',
			'fontsource-website',
			'--release-mode',
			'symbol-set',
			'--delete-after',
		],
		{
			stdio: 'inherit',
			env: {
				...process.env,
				HOG_PERSONAL_API_KEY: process.env.POSTHOG_API_KEY,
				HOG_PROJECT_ID: '280021',
				HOG_HOST: 'https://eu.posthog.com',
			},
		},
	);
}
