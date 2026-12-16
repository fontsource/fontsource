import type { FontContext } from '@fontsource-utils/core';
import { inspectFont, summarizeFont } from '@fontsource-utils/core/inspection';

import { sha256 } from '../content.ts';
import type { FamilySource } from './schema.ts';

// Keep Unicode coverage for selection without persisting the full ranges.
export async function inspectSource(
	ctx: FontContext,
	path: string,
	contents: Uint8Array,
	variant?: FamilySource['variant'],
) {
	const inspected = await inspectFont(ctx, new Uint8Array(contents)).catch(
		(error: unknown) => {
			throw new Error(
				`${path}: ${error instanceof Error ? error.message : error}`,
				{ cause: error },
			);
		},
	);
	const source: FamilySource = {
		path,
		sha256: sha256(contents),
		size: contents.byteLength,
		variant,
		inspection: summarizeFont(inspected),
	};
	return { source, coverage: inspected.unicodeRanges };
}
