import { safeErrorType } from '@fontsource-utils/telemetry';

import { ArchiveError } from './download';

// Start the download without blocking hydration. Hand off global errors to
// the SDK once it has installed its own listeners.
function loadAnalytics() {
	const landing = new URL(location.href);
	const listeners = new AbortController();
	const options = { signal: listeners.signal };
	window.addEventListener(
		'error',
		(event) => {
			captureException(event.error ?? new Error(event.message), {
				startupError: 'onerror',
				filename: event.filename,
				lineno: event.lineno,
				colno: event.colno,
			});
		},
		options,
	);
	window.addEventListener(
		'unhandledrejection',
		(event) => {
			captureException(event.reason, { startupError: 'onunhandledrejection' });
		},
		options,
	);

	return import('@/utils/analytics.client')
		.then(({ initAnalytics }) => initAnalytics(landing))
		.catch(() => console.error('Could not load analytics'))
		.finally(() => listeners.abort());
}

let analytics: ReturnType<typeof loadAnalytics> | undefined;
export function startAnalytics() {
	analytics ??= loadAnalytics();
}

// Only for uncaught framework errors; preserve their original stacks.
export function captureException(
	error: unknown,
	properties?: Record<string, unknown>,
) {
	if (!analytics) {
		return;
	}
	const { origin, pathname } = location;
	void analytics
		.then((client) => {
			client?.captureException(error, {
				$current_url: origin + pathname,
				$pathname: pathname,
				...properties,
			});
		})
		.catch(() => console.error('Could not report browser error'));
}

const sources = {
	'family-archive': 'font-download',
	'font-set-archive': 'font-download',
	convert: 'font-tools',
	optimize: 'font-tools',
	'tools-zip': 'font-tools',
	'tools-download': 'font-tools',
};

export const logger = {
	error(error: unknown, { operation }: { operation: keyof typeof sources }) {
		if (error instanceof ArchiveError && error.expected) {
			return;
		}
		const failure = new Error(`Operation failed: ${operation}`);
		const fields = {
			source: sources[operation],
			operation,
			reason: error instanceof ArchiveError ? error.code : safeErrorType(error),
		};
		console.error(failure.message, fields);
		captureException(failure, fields);
	},
};
