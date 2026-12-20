import { StrictMode, startTransition } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { isRouteErrorResponse } from 'react-router';
import { HydratedRouter } from 'react-router/dom';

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
		.catch((error) => {
			console.error('Could not load analytics', error);
		})
		.finally(() => listeners.abort());
}

const analytics = import.meta.env.PROD ? loadAnalytics() : undefined;

function captureException(
	error: unknown,
	properties?: Record<string, unknown>,
) {
	const { href, pathname } = location;
	void analytics?.then((client) => {
		client?.captureException(error, {
			$current_url: href,
			$pathname: pathname,
			...properties,
		});
	});
}

startTransition(() => {
	hydrateRoot(
		document,
		<StrictMode>
			<HydratedRouter
				onError={(error, { pattern, errorInfo }) => {
					if (!import.meta.env.PROD) {
						return;
					}
					const response = isRouteErrorResponse(error) ? error : undefined;
					if (response && response.status < 500) {
						return;
					}
					// Capture the API message instead of the router response's object keys.
					const exception = response
						? new Error(
								`HTTP ${response.status}: ${
									typeof response.data?.error === 'string'
										? response.data.error
										: response.statusText
								}`,
							)
						: error;
					captureException(exception, {
						source: 'react-router',
						route: pattern,
						status: response?.status,
						componentStack: errorInfo?.componentStack,
					});
				}}
			/>
		</StrictMode>,
		{
			onRecoverableError(error, errorInfo) {
				console.error(error);
				if (import.meta.env.PROD) {
					captureException(error, {
						source: 'react-hydration',
						componentStack: errorInfo.componentStack,
					});
				}
			},
		},
	);
});
