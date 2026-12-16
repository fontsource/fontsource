import { useLocation, useNavigate, useNavigation } from 'react-router';

import { readPreview, rememberPreview } from '@/utils/preview-handoff';
import type { RegistryFamily, RegistrySource } from '@/utils/registry';

export function SubsetAction({
	registry,
	source,
	text,
}: {
	registry: RegistryFamily;
	source?: RegistrySource;
	text?: string;
}) {
	const { state } = useLocation();
	const navigate = useNavigate();
	const navigation = useNavigation();
	const preview = readPreview(state?.previewKey, registry.id);
	const sourceHash =
		source?.sha256 ?? preview?.sourceHash ?? registry.previewSource;
	const params = new URLSearchParams({ font: registry.id, source: sourceHash });
	const url = `/tools/optimizer?${params}`;
	const pending = navigation.location?.pathname === '/tools/optimizer';
	function open() {
		let previewKey = preview?.key;
		if (text !== undefined) {
			previewKey = crypto.randomUUID();
			rememberPreview({
				key: previewKey,
				familyId: registry.id,
				sourceHash,
				selection: text,
			});
		}
		void navigate(url, { state: { previewKey } });
	}
	return (
		<button
			type="button"
			onClick={open}
			disabled={pending || (text !== undefined && !text.trim())}
		>
			{pending
				? 'Opening…'
				: text === undefined
					? 'Customize webfont'
					: 'Use selected characters'}
		</button>
	);
}
