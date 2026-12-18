import { UnicodeSet } from '@ayuhito/unicode-set';
import type { FontInspection } from '@fontsource-utils/core';

import { DisclosureSummary } from '@/design-system/controls/DisclosureSummary';
import { getOpenTypeTags } from '@/utils/registry';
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
	const points = textCodepoints(text ?? '');
	const missing = points.size
		? points.difference(new UnicodeSet(result.unicodeRanges))
		: points;
	const lost = missing.size
		? missing.intersection(new UnicodeSet(before.unicodeRanges)).size
		: 0;
	return (
		<div className={classes.check}>
			{lost > 0 && (
				<p role="status">
					{lost === 1
						? '1 character was lost during export.'
						: `${lost} characters were lost during export.`}
				</p>
			)}
			<details>
				<DisclosureSummary>Compare with original</DisclosureSummary>
				{points.size > 0 && missing.size === 0 && (
					<p>
						{points.size === 1
							? '1 character included'
							: `${points.size} distinct characters included`}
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
