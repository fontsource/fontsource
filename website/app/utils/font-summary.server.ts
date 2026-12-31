import type { GetFontResponse } from '@fontsource-utils/api';
import { type MarkdownToJSX, parser, RuleType } from 'markdown-to-jsx/markdown';

const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });
const metaLength = 140;
const previewLength = 300;

const paragraphText = (nodes: MarkdownToJSX.ASTNode[]): string =>
	nodes
		.map((node) => {
			switch (node.type) {
				case RuleType.text:
				case RuleType.codeInline:
					return node.text;
				case RuleType.textFormatted:
				case RuleType.link:
					return paragraphText(node.children);
				case RuleType.breakLine:
					return ' ';
				default:
					return '';
			}
		})
		.join('');

const previewExcerpt = (text: string) => {
	let excerpt = '';
	let count = 0;
	for (const { index, segment } of sentences.segment(text)) {
		const end = index + segment.length;
		const part = segment.trimEnd();
		// List introductions and source links need the rest of the About page.
		if (part.endsWith(':') || /https?:\/\/|\.[a-z]{2,}\//iu.test(part)) {
			break;
		}
		// Intl.Segmenter can split names like Edwin W. Shaar or St. Petersburg.
		if (
			end < text.length &&
			/\b(?:[A-Z]|Dr|St|Mr|Mrs|Ms|Prof)\.$/u.test(part)
		) {
			continue;
		}
		const next = text.slice(0, end).trimEnd();
		const punctuation = /[\p{L}\p{N}]$/u.test(next) ? '.' : '';
		if (next.length + punctuation.length > previewLength) {
			break;
		}
		excerpt = next + punctuation;
		count += 1;
		if (count === 3) {
			break;
		}
	}
	return excerpt;
};

export const getFontSummaries = (
	metadata: Pick<GetFontResponse, 'family' | 'category'>,
	description?: string,
	designer?: string,
) => {
	const paragraphs = description
		? parser(description).filter((node) => node.type === RuleType.paragraph)
		: [];
	const text = (index: number) =>
		paragraphText(paragraphs[index]?.children ?? [])
			.replace(/\s+/gu, ' ')
			.trim();
	const opening = text(0);
	const [firstSentence] = sentences.segment(opening);
	const sentence = firstSentence?.segment.trim();
	const kind =
		metadata.category === 'icons'
			? 'an icon'
			: metadata.category === 'other'
				? 'a'
				: `a ${metadata.category}`;
	const fact = `${metadata.family} is ${kind} font`;
	const credit = designer?.trim();
	const fallback =
		credit && `${fact} by ${credit}.`.length <= metaLength
			? `${fact} by ${credit}.`
			: `${fact}.`;
	let meta = fallback;
	if (sentence && sentence.length <= metaLength) {
		meta = /[.!?]$/u.test(sentence) ? sentence : `${sentence}.`;
	}

	// Some families credit the foundry in a standalone opening paragraph.
	const prose = opening.startsWith('Foundry:') ? text(1) : opening;
	return { meta, preview: previewExcerpt(prose) || fallback };
};
