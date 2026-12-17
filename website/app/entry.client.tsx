import {
	AnalyticsExtensions,
	ErrorTrackingExtensions,
} from 'posthog-js/dist/extension-bundles';
import posthog from 'posthog-js/dist/module.slim';
import { StrictMode, startTransition } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { isRouteErrorResponse } from 'react-router';
import { HydratedRouter } from 'react-router/dom';

import { posthogHost, posthogProjectToken } from '@/utils/posthog';

if (import.meta.env.PROD) {
	posthog.init(posthogProjectToken, {
		__extensionClasses: {
			...AnalyticsExtensions,
			...ErrorTrackingExtensions,
		},
		api_host: posthogHost,
		ui_host: 'https://eu.posthog.com',
		defaults: '2026-05-30',
		cookieless_mode: 'always',
		autocapture: false,
		rageclick: false,
		capture_pageview: 'history_change',
		disable_session_recording: true,
		disable_surveys: true,
		capture_performance: { web_vitals: true, network_timing: false },
		capture_exceptions: true,
		capture_heatmaps: true,
		capture_dead_clicks: false,
		advanced_disable_flags: true,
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
					posthog.captureException(exception, {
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
					posthog.captureException(error, {
						source: 'react-hydration',
						componentStack: errorInfo.componentStack,
					});
				}
			},
		},
	);
});
