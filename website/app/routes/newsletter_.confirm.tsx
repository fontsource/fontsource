import { useState } from 'react';
import { type MetaFunction, useLoaderData } from 'react-router';

import {
	type ConfirmationState,
	NewsletterConfirmation,
} from '@/components/NewsletterConfirmation';
import { archive } from '@/newsletter/issues';

export const loader = () => archive[0].number;

export const meta: MetaFunction = () => [
	{ title: 'Confirm subscription — Fontsource Digest' },
	{ name: 'robots', content: 'noindex' },
];

export default function ConfirmNewsletter() {
	const [state, setState] = useState<ConfirmationState>('ready');

	async function confirm() {
		const link = location.href;
		const contactId = location.hash.slice(1);
		if (!contactId) {
			return setState('invalid');
		}
		setState('pending');
		try {
			const response = await fetch('/resources/newsletter', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ confirm: contactId }),
				signal: AbortSignal.timeout(15000),
			});
			if (response.status === 204) {
				if (location.href === link) {
					history.replaceState(history.state, '', location.pathname);
				}
				setState('confirmed');
			} else {
				setState(response.status === 400 ? 'invalid' : 'failed');
			}
		} catch {
			setState('failed');
		}
	}

	return (
		<NewsletterConfirmation
			state={state}
			onConfirm={confirm}
			latestIssue={useLoaderData<typeof loader>()}
		/>
	);
}
