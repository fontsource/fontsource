import type { FontContext } from '@fontsource-utils/core';
import { inspectFont, summarizeFont } from '@fontsource-utils/core/inspection';
import { sha256 } from '@fontsource-utils/formats/content';
import type { FamilySource } from '@fontsource-utils/formats/family';

export async function inspectSource(
	ctx: FontContext,
	path: string,
	contents: Uint8Array,
	variant?: FamilySource['variant'],
): Promise<FamilySource> {
	const inspected = await inspectFont(ctx, new Uint8Array(contents)).catch(
		(error: unknown) => {
			throw new Error(
				`${path}: ${error instanceof Error ? error.message : error}`,
				{ cause: error },
			);
		},
	);
	return {
		path,
		sha256: sha256(contents),
		size: contents.byteLength,
		variant,
		inspection: summarizeFont(inspected),
	};
}
