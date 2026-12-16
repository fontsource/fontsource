export const fontDisplayOptions = [
	{ value: 'swap', label: 'swap — show fallback first' },
	{ value: 'fallback', label: 'fallback — wait briefly' },
	{ value: 'optional', label: 'optional — only if ready' },
	{ value: 'block', label: 'block — hide text briefly' },
	{ value: 'auto', label: 'auto — browser default' },
] as const;
export type FontDisplay = (typeof fontDisplayOptions)[number]['value'];
export const fontDisplays = fontDisplayOptions.map(({ value }) => value);
export const displayDescriptions: Record<FontDisplay, string> = {
	auto: 'Let the browser decide how to display text while the font loads.',
	block:
		'Hide text briefly while the font loads. If it takes longer, show a fallback font until it’s ready.',
	swap: 'Show a fallback font while the web font loads, then switch to the web font.',
	fallback:
		'Switch to the web font only if it loads within a short time. Otherwise, keep the fallback font.',
	optional:
		'Use the web font only if it’s ready almost immediately. The browser may skip the download.',
};
