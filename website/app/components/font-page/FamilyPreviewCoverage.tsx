import { observer, useValue } from '@legendapp/state/react';
import { useDebouncedValue } from '@mantine/hooks';
import { useMemo } from 'react';
import { Link, useLocation } from 'react-router';

import { CharacterCoverage } from '@/design-system/patterns/CharacterCoverage';
import { useMissingCharacters } from '@/hooks/useMissingCharacters';
import { usesNameLigatures } from '@/utils/registry';
import { familyNavigation } from './FamilyPageShell';
import { usePreviewEditor } from './FamilyPreviewContext';
import {
	getActiveCapabilities,
	getActivePreviewText,
} from './FamilyPreviewState';

const PreviewCoverage = observer(() => {
	const model = usePreviewEditor();
	const location = useLocation();
	const activeText = useValue(() => getActivePreviewText(model));
	const capabilities = useValue(() => getActiveCapabilities(model));
	const [text] = useDebouncedValue(activeText, 300);
	const catalogNames = useMemo(
		() => new Set(model.symbolNames ?? []),
		[model.symbolNames],
	);
	const checksSymbolNames = usesNameLigatures(model.registry);
	const unmapped = useMissingCharacters(
		text,
		checksSymbolNames ? undefined : capabilities,
	);
	if (!text.trim()) {
		return null;
	}

	let items = unmapped;
	if (checksSymbolNames) {
		if (!catalogNames.size) {
			return null;
		}
		items = Array.from(new Set(text.trim().split(/\s+/u))).filter(
			(name) => !catalogNames.has(name),
		);
	}
	return (
		<CharacterCoverage
			items={items}
			kind={checksSymbolNames ? 'symbols' : 'characters'}
		>
			<Link
				to={`/fonts/${model.metadata.id}/glyphs`}
				state={familyNavigation(location, true)}
			>
				{model.familyKind === 'symbols' ? 'Browse symbols' : 'Browse glyphs'}
			</Link>
		</CharacterCoverage>
	);
});

export { PreviewCoverage };
