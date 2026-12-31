export const latinSentence = 'Sphinx of black quartz, judge my vow.';

export const previewFontSize = {
	label: 'Font size',
	unit: 'px',
	min: 8,
	max: 300,
};

export const catalogFontSize = { ...previewFontSize, min: 0, max: 100 };

export const previewModeOptions = [
	{ label: 'Headline', value: 'headline' },
	{ label: 'Paragraph', value: 'paragraph' },
	{ label: 'Waterfall', value: 'waterfall' },
	{ label: 'Compare', value: 'compare' },
] as const;

export type PreviewMode = (typeof previewModeOptions)[number]['value'];

export const sampleLengths: Record<PreviewMode, 'short' | 'long'> = {
	headline: 'short',
	paragraph: 'long',
	waterfall: 'short',
	compare: 'short',
};
