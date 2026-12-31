import type { LanguageCatalog } from '@fontsource-utils/formats/family';
import type { GoogleRawSampleText } from '@fontsource-utils/providers/google/metadata';

// Offline sources only. These strings are for display, never orthography matching.
export function googleParagraph(text: GoogleRawSampleText) {
	const paragraph = [text.specimen_32, text.specimen_36, text.specimen_48]
		.map((value) => value?.trim())
		.find(
			(value) =>
				value &&
				[...value].length <= 220 &&
				/\p{Sentence_Terminal}[\p{Pe}\p{Pf}"'»]*$/u.test(value),
		);

	if (!paragraph) {
		return;
	}
	// Google repeats short passages to fill a specimen at a given size.
	const lines = paragraph.split('\n');
	return lines.every((line) => line === lines[0]) ? lines[0] : paragraph;
}

export function fableSample(
	tag: string,
	source: string,
	record: LanguageCatalog[string],
	fallback?: string,
) {
	const [heading, , body] = source.trim().split(/\r?\n\r?\n/);
	if (!heading.startsWith('# ') || !body) {
		throw new Error(`Unexpected fable format: ${tag}.md`);
	}
	const title = heading.slice(2).trim();
	const sentences = [
		...new Intl.Segmenter(tag, { granularity: 'sentence' }).segment(body),
	];
	const opening = sentences
		.slice(0, 2)
		.map((s) => s.segment)
		.join('')
		.trim();
	const paragraph =
		sentences.length >= 2 && [...opening].length <= 280 ? opening : fallback;
	// Don't replace a renderable phrase with a heading that needs extra glyphs.
	const safe =
		!record.sampleText ||
		[...title].every(
			(c) =>
				/\s/u.test(c) ||
				record.sampleText?.short.includes(c) ||
				record.requiredCodepoints?.includes(c.codePointAt(0) ?? 0),
		);
	if (safe || paragraph) {
		return { title: safe ? title : undefined, paragraph };
	}
	return undefined;
}
