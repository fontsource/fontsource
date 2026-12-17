import type { FontInspection } from '@fontsource-utils/core';

import { DisclosureSummary } from '@/design-system/controls/DisclosureSummary';
import {
	createRegistryCodepointMatcher,
	getOpenTypeTags,
} from '@/utils/registry';
import type { InspectedSource } from './model';
import classes from './Specimen.module.css';
import { textCodepoints } from './utils';

export function Proof({
	source,
	result,
	text,
}: {
	source: InspectedSource;
	result: FontInspection;
	text?: string;
}) {
	const before = source.inspection;
	const kept = new Set(getOpenTypeTags(result));
	const dropped = getOpenTypeTags(before).filter((tag) => !kept.has(tag));
	const points = text ? textCodepoints(text) : [];
	const supports = points.length
		? createRegistryCodepointMatcher(result)
		: undefined;
	const missing = supports ? points.filter((point) => !supports(point)) : [];
	const lost = missing.length
		? missing.filter(createRegistryCodepointMatcher(before))
		: [];
	return (
		<div className={classes.check}>
			{lost.length > 0 && (
				<p role="status">
					{lost.length === 1
						? '1 character was lost during export.'
						: `${lost.length} characters were lost during export.`}
				</p>
			)}
			<details>
				<DisclosureSummary>Compare with original</DisclosureSummary>
				{points.length > 0 && missing.length === 0 && (
					<p>
						{points.length === 1
							? '1 character included'
							: `${points.length} distinct characters included`}
					</p>
				)}
				<p>
					Glyphs: {before.glyphs} → {result.glyphs}
					{before.axes.length > 0 &&
						(before.axes.length === result.axes.length
							? ' · All variable axes kept'
							: ` · Variable axes: ${before.axes.length} → ${result.axes.length}`)}
				</p>
				{dropped.length > 0 && (
					<p>
						Removed OpenType features: <code>{dropped.join(', ')}</code>
					</p>
				)}
			</details>
		</div>
	);
}
