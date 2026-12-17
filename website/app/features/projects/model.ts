import type { GetRegistryFamilyResponse } from '@fontsource-utils/api';
import { z } from 'zod';

const MAX_FONT_SET_SIZE = 100;

interface ResolvedFontSetFamily {
	familyId: string;
	family: string;
	classification: GetRegistryFamilyResponse['classifications'][number];
	designer?: string;
	packageName: string;
	packageVersion: string;
	versions: { static?: string; variable?: string };
	fontFamily: string;
	previewText?: string;
	license: {
		id: string;
		url?: string;
	};
}

const fontSetItemSchema = z.object({
	familyId: z.string().min(1),
});

const currentProjectSnapshotSchema = z
	.array(fontSetItemSchema)
	.max(MAX_FONT_SET_SIZE)
	.transform((items) => [
		...new Map(items.map((item) => [item.familyId, item])).values(),
	]);

type CurrentProjectSnapshot = z.infer<typeof currentProjectSnapshotSchema>;

export type { CurrentProjectSnapshot, ResolvedFontSetFamily };
export { currentProjectSnapshotSchema, MAX_FONT_SET_SIZE };
