import {
	posthogHost,
	posthogProjectToken,
} from '@fontsource-utils/telemetry/posthog';
import {
	AnalyticsExtensions,
	ErrorTrackingExtensions,
} from 'posthog-js/dist/extension-bundles';
import posthog from 'posthog-js/dist/module.slim';

import { filterFailureProperties } from './failure-properties';

function landingProperties(url: URL) {
	const campaign: Record<string, string> = {};
	for (const key of [
		'utm_source',
		'utm_medium',
		'utm_campaign',
		'utm_term',
		'utm_content',
	]) {
		const value = url.searchParams.get(key);
		if (value) {
			campaign[key] = value;
		}
	}
	return { $current_url: url.href, $pathname: url.pathname, ...campaign };
}

export function initAnalytics(landing: URL) {
	let firstPageview: Record<string, string> | undefined;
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
		loaded(client) {
			// History tracking starts at the current URL. Restore a missed landing
			// page, but don't count query-only changes as a second visit.
			if (landing.pathname !== location.pathname) {
				client.capture('$pageview', landingProperties(landing));
				firstPageview = { $prev_pageview_pathname: landing.pathname };
			} else if (landing.href !== location.href) {
				firstPageview = landingProperties(landing);
			}
		},
		before_send(event) {
			if (event?.event === '$pageview' && firstPageview) {
				Object.assign(event.properties, firstPageview);
				firstPageview = undefined;
			}
			if (event?.event !== '$exception') {
				return event;
			}

			if (
				event.properties.source === 'font-download' ||
				event.properties.source === 'font-tools'
			) {
				filterFailureProperties(event.properties);
			} else {
				delete event.properties.$referrer;
				delete event.properties.$initial_referrer;
			}
			// Errors queued during startup were uncaught, not handled by React.
			if (event.properties.startupError) {
				const exception = event.properties.$exception_list?.[0];
				if (exception?.mechanism) {
					exception.mechanism.handled = false;
					exception.mechanism.type = event.properties.startupError;
				}
			}
			return event;
		},
		disable_session_recording: true,
		disable_surveys: true,
		capture_performance: { web_vitals: true, network_timing: false },
		capture_exceptions: true,
		capture_heatmaps: true,
		capture_dead_clicks: false,
		advanced_disable_flags: true,
	});
	return posthog;
}
