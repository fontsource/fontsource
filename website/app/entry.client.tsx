import { StrictMode, startTransition } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { isRouteErrorResponse } from 'react-router';
import { HydratedRouter } from 'react-router/dom';

import { captureException, startAnalytics } from '@/utils/errors.client';

// Confirmation links carry a private URL fragment. Never send it to analytics.
if (
	import.meta.env.PROD &&
	!/^\/newsletter\/confirm\/?$/i.test(location.pathname)
) {
	startAnalytics();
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
