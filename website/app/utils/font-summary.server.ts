import type { GetFontResponse } from '@fontsource-utils/api';
import { type MarkdownToJSX, parser, RuleType } from 'markdown-to-jsx/markdown';

const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });
const summaryLength = 140;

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

export const getFontSummary = (
	metadata: Pick<GetFontResponse, 'family' | 'category'>,
	description?: string,
	designer?: string,
) => {
	const paragraph = description
		? parser(description).find((node) => node.type === RuleType.paragraph)
		: undefined;
	const text = paragraph
		? paragraphText(paragraph.children).replace(/\s+/gu, ' ').trim()
		: '';
	const [firstSentence] = sentences.segment(text);
	const sentence = firstSentence?.segment.trim();
	// Keep complete sentences; long upstream stories fall back to structured facts.
	if (sentence && sentence.length <= summaryLength) {
		return /[.!?]$/u.test(sentence) ? sentence : `${sentence}.`;
	}

	const kind =
		metadata.category === 'icons'
			? 'an icon'
			: metadata.category === 'other'
				? 'a'
				: `a ${metadata.category}`;
	const fact = `${metadata.family} is ${kind} font`;
	const credit = designer?.trim();
	return credit && `${fact} by ${credit}.`.length <= summaryLength
		? `${fact} by ${credit}.`
		: `${fact}.`;
};
