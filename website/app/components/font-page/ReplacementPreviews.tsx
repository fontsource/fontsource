import { useValue } from '@legendapp/state/react';

import { FontCard } from '@/features/discovery/FontCard';
import { FontRecommendations } from '@/features/discovery/FontRecommendations';
import { type FontCardSummary, getFontDisplayName } from '@/utils/font-summary';
import type { FontRecommendation } from '@/utils/search';
import { usePreviewEditor } from './FamilyPreviewContext';
import {
	getActivePreviewText,
	getSelectedLanguage,
} from './FamilyPreviewState';

export default function ReplacementPreviews({
	fonts,
}: {
	fonts: FontCardSummary[];
}) {
	const model = usePreviewEditor();
	const text = useValue(() => getActivePreviewText(model));
	const custom = useValue(() => model.state$.customText.get() !== null);
	const language = useValue(() => getSelectedLanguage(model));
	const recommendation: FontRecommendation = {
		kind: 'replacement',
		original: getFontDisplayName(model.metadata, model.registry),
		originalId: model.metadata.id,
	};
	return (
		<FontRecommendations
			recommendation={recommendation}
			layout="grid"
			count={fonts.length}
			onFamilyPage
		>
			{fonts.map((font) => (
				<FontCard
					key={font.id}
					font={font}
					recommendation={recommendation}
					previewText={text}
					hasSelectedText={custom || Boolean(language)}
					previewLanguage={custom ? undefined : language}
					size={32}
					fromFamilyId={model.metadata.id}
				/>
			))}
		</FontRecommendations>
	);
}
