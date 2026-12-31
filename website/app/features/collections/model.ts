import { z } from 'zod/mini';

const FAVORITES_COLLECTION_ID = 'favorites';
const MAX_COLLECTION_NAME_LENGTH = 64;
const collectionNameSegmenter = new Intl.Segmenter(undefined, {
	granularity: 'grapheme',
});

// Preserve the user's spelling for display while comparing equivalent input.
const formatCollectionName = (name: string) => name.trim().normalize('NFC');
const normalizeCollectionName = (name: string) =>
	formatCollectionName(name).toLowerCase().normalize('NFC');

// Collection limits are based on visible characters. Grapheme segmentation keeps
// composed scripts and emoji from being penalized for their code point count.
const getCollectionNameLength = (name: string) =>
	Array.from(collectionNameSegmenter.segment(name)).length;

export function collectionNameError(
	collections: readonly { id: string; name: string }[],
	name: string,
	ignoredId?: string,
) {
	const normalized = normalizeCollectionName(name);
	if (
		normalized === 'favorites' ||
		collections.some(
			(item) =>
				item.id !== ignoredId &&
				normalizeCollectionName(item.name) === normalized,
		)
	) {
		return 'A collection with this name already exists.';
	}
	if (
		getCollectionNameLength(formatCollectionName(name)) >
		MAX_COLLECTION_NAME_LENGTH
	) {
		return `Collection names must be ${MAX_COLLECTION_NAME_LENGTH} characters or fewer.`;
	}
	return undefined;
}

export function filterCollections<T extends { name: string }>(
	collections: T[],
	query: string,
) {
	const normalizedQuery = normalizeCollectionName(query);
	const visibleCollections = normalizedQuery
		? collections.filter((item) =>
				normalizeCollectionName(item.name).includes(normalizedQuery),
			)
		: collections;
	return {
		normalizedQuery,
		visibleCollections,
		showSearch: collections.length >= 9 || query.length > 0,
	};
}

const nonEmptyString = z.string().check(z.minLength(1));

const collectionFontLabelSchema = z.object({
	id: nonEmptyString,
	family: nonEmptyString,
});

const cachedFontLabelSchema = z.omit(collectionFontLabelSchema, { id: true });

const fontCollectionSchema = z.object({
	id: nonEmptyString,
	name: z.string().check(
		z.trim(),
		z.minLength(1),
		z.refine(
			(name) => getCollectionNameLength(name) <= MAX_COLLECTION_NAME_LENGTH,
		),
	),
	fontIds: z.array(nonEmptyString),
});

const collectionsSnapshotSchema = z
	.object({
		favoriteFontIds: z.array(nonEmptyString),
		collections: z.array(fontCollectionSchema),
		fontCache: z.record(z.string(), cachedFontLabelSchema),
	})
	.check(
		z.superRefine((snapshot, context) => {
			const unique = (values: readonly string[]) =>
				new Set(values).size === values.length;
			if (!unique(snapshot.favoriteFontIds)) {
				context.addIssue({
					code: 'custom',
					message: 'Favorite font IDs must be unique.',
				});
			}
			if (!unique(snapshot.collections.map((collection) => collection.id))) {
				context.addIssue({
					code: 'custom',
					message: 'Collection IDs must be unique.',
				});
			}
			for (const collection of snapshot.collections) {
				if (!unique(collection.fontIds)) {
					context.addIssue({
						code: 'custom',
						message: `Font IDs in ${collection.name} must be unique.`,
					});
				}
			}
		}),
		z.refine(
			(snapshot) =>
				new Set([
					'favorites',
					...snapshot.collections.map((collection) =>
						normalizeCollectionName(collection.name),
					),
				]).size ===
				snapshot.collections.length + 1,
			{ message: 'Collection names must be unique.' },
		),
		z.refine(
			(snapshot) => {
				const fontIds = [
					...snapshot.favoriteFontIds,
					...snapshot.collections.flatMap((collection) => collection.fontIds),
				];
				return fontIds.every((fontId) => snapshot.fontCache[fontId]);
			},
			{ message: 'Every collection font must have cached metadata.' },
		),
	);

type CollectionsSnapshot = z.infer<typeof collectionsSnapshotSchema>;
type CollectionFontLabel = z.infer<typeof collectionFontLabelSchema>;

const createEmptyCollectionsSnapshot = (): CollectionsSnapshot => ({
	favoriteFontIds: [],
	collections: [],
	fontCache: {},
});

export type { CollectionFontLabel, CollectionsSnapshot };
export {
	collectionsSnapshotSchema,
	createEmptyCollectionsSnapshot,
	FAVORITES_COLLECTION_ID,
	formatCollectionName,
};
