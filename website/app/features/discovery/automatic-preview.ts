import type { FontSummary } from '@/utils/font-summary';
import { previewText } from '@/utils/preview-text';

export interface PreviewIndex {
	fallbacks: Record<string, string | undefined>;
	missing: Record<string, string | undefined>;
}

export function automaticPreview(
	font: Pick<FontSummary, 'id' | 'sampleText'>,
	text: string,
	index: PreviewIndex | undefined,
) {
	const curated = font.sampleText?.short;
	if (!index || text === curated) {
		return text;
	}
	const fallback = index.fallbacks[font.id] ?? previewText.language.fallback;
	if (text === previewText.language.fallback) {
		return fallback;
	}
	const missing = index.missing[font.id];
	if (!missing) {
		return text;
	}
	const supported = (value: string) =>
		![...value].some((c) => missing.includes(c));
	if (supported(text)) {
		return text;
	}
	return (
		supportedPassage(text, supported) ??
		curated ??
		sampleGlyphs(text, supported) ??
		fallback
	);
}

function supportedPassage(text: string, supported: (value: string) => boolean) {
	const normalized = text.normalize();
	if (supported(normalized)) {
		return normalized;
	}

	// Keep a continuous passage. Don't splice words together or drop accents.
	let best = '';
	let current = '';
	for (const part of text.split(/(\s+|[\p{Sentence_Terminal},;،，；]+)/u)) {
		current = supported(part) ? current + part : '';
		if (current.trim().length > best.length) {
			best = current.trim();
		}
	}
	// One or two surviving letters aren't enough to demonstrate a typeface.
	if ((best.match(/[\p{L}\p{N}\p{S}]/gu)?.length ?? 0) >= 3) {
		return best;
	}
}

function sampleGlyphs(text: string, supported: (value: string) => boolean) {
	const glyphs = new Set<string>();
	for (const { segment } of new Intl.Segmenter().segment(text)) {
		if (supported(segment) && /[\p{L}\p{N}\p{S}]/u.test(segment)) {
			glyphs.add(segment);
			if (glyphs.size === 12) {
				break;
			}
		}
	}
	return [...glyphs].join(' ') || undefined;
}
