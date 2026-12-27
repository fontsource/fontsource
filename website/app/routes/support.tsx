import type { MetaFunction } from 'react-router';

import { SupportPage } from '@/components/SupportPage';
import { ogMeta } from '@/utils/meta';

export const meta: MetaFunction = () =>
	ogMeta({
		title: 'Support Fontsource',
		description:
			'Help keep Fontsource free and open source. Support the public API, font updates and tools, or get in touch.',
	});

export default function Support() {
	const username = import.meta.env.VITE_KOFI_USERNAME?.trim();

	return (
		<SupportPage
			koFiUrl={
				username
					? `https://ko-fi.com/${encodeURIComponent(username)}`
					: undefined
			}
		/>
	);
}
