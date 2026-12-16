import type { FontInspection } from '@fontsource-utils/core';

import {
	createRegistryCodepointMatcher,
	getOpenTypeTags,
} from '@/utils/registry';
import type { InspectedSource } from './model';
import classes from './Specimen.module.css';
import { textCodepoints } from './utils';

function characterCount(count: number) {
	return count === 1 ? '1 character' : `${count} characters`;
}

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
			{missing.length > 0 && (
				<p role="status">
					{missing.length > lost.length &&
						`The original font doesn’t support ${characterCount(missing.length - lost.length)} in your text. `}
					{lost.length > 0 &&
						`Exporting removed ${characterCount(lost.length)} from your text.`}
				</p>
			)}
			<details>
				<summary>Compare with original</summary>
				{points.length > 0 && missing.length === 0 && (
					<p>{characterCount(points.length)} included</p>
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
