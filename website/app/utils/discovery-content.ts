interface DiscoveryContent {
	description: string;
	intro: string;
}

export const tagDiscoveryContent: Record<
	string,
	DiscoveryContent & { aliases: string[]; specimen: string }
> = {
	'arabic/kufi': {
		aliases: ['العربية', 'Kufic', 'كوفي'],
		specimen: 'الخط الكوفي',
		description:
			'Browse open-source Kufi fonts, from manuscript-inspired Kufic lettering to square, grid-based designs. Preview your Arabic text and compare families.',
		intro:
			'Compare the angular strokes and broad spacing of Kufic lettering, from manuscript forms to square Kufi.',
	},
	'arabic/naskh': {
		aliases: ['العربية', 'نسخ'],
		specimen: 'خط النسخ',
		description:
			'Browse open-source Naskh fonts for Arabic text. Compare how each typeface handles joined letters, dots and vowel marks at reading sizes.',
		intro:
			'Try a paragraph in Naskh to compare the rounded joins and the space for dots and vowel marks between lines.',
	},
	'arabic/nastaliq': {
		aliases: [
			'العربية',
			'Nastaleeq',
			'Nastalik',
			'Urdu',
			'Persian',
			'نستعلیق',
			'نستعليق',
		],
		specimen: 'خط نستعلیق',
		description:
			'Browse open-source Nastaliq fonts for Urdu and Persian text. Compare the sloping lines and cascading letterforms of Nastaleeq designs.',
		intro:
			'Try your own text in Nastaliq (Nastaleeq) and compare how the cascading letters fit between lines.',
	},
};

export const categoryDiscoveryContent: Record<
	string,
	DiscoveryContent & { label: string }
> = {
	display: {
		description:
			'Browse open-source display fonts for headlines, posters, and branding. Preview your text, compare styles, and self-host with Fontsource.',
		intro:
			'Find expressive typefaces for headlines, posters, branding, and bold visual moments.',
		label: 'Display',
	},
	handwriting: {
		description:
			'Explore open-source handwriting fonts in script, brush, and informal styles. Preview your text and self-host your chosen family.',
		intro:
			'Explore script, brush, and informal typefaces when your words need a more personal voice.',
		label: 'Handwriting',
	},
	icons: {
		description:
			'Browse open-source icon fonts for interface symbols and pictograms, preview each family, and self-host the assets your project needs.',
		intro:
			'Browse symbol and pictogram typefaces for interfaces, controls, and reusable visual systems.',
		label: 'Icon',
	},
	monospace: {
		description:
			'Explore open-source monospace fonts for code, terminals, data, and technical interfaces. Preview and self-host with Fontsource.',
		intro:
			'Compare fixed-width typefaces for code, data, interfaces, and precise editorial details.',
		label: 'Monospace',
	},
	'sans-serif': {
		description:
			'Browse open-source sans serif fonts for interfaces, branding, and readable text. Compare families and self-host with Fontsource.',
		intro:
			'Explore versatile typefaces for interfaces, branding, and clear everyday reading.',
		label: 'Sans Serif',
	},
	'slab-serif': {
		label: 'Slab Serif',
		description:
			'Browse open-source slab serif fonts with substantial, block-like serifs. Preview families for headlines, branding, and text, then self-host with Fontsource.',
		intro:
			'Explore typefaces with substantial, block-like serifs, from geometric designs to softer styles for text and headlines.',
	},
	symbols: {
		label: 'Symbols',
		description:
			'Explore open-source symbol fonts for icons, mathematics, music, and pictograms. Compare families and self-host with Fontsource.',
		intro:
			'Find specialist typefaces for symbols, from interface icons and pictograms to mathematical and musical notation.',
	},
	serif: {
		description:
			'Explore open-source serif fonts for editorial design, branding, and long-form text. Preview, compare, and self-host with Fontsource.',
		intro:
			'Browse distinctive typefaces for editorial design, branding, and comfortable long-form reading.',
		label: 'Serif',
	},
} satisfies Record<string, DiscoveryContent & { label: string }>;

export const variableDiscoveryContent: DiscoveryContent = {
	description:
		'Browse open-source variable fonts with adjustable weight, width, and other axes. Preview variations and self-host with Fontsource.',
	intro:
		'Explore flexible typefaces with adjustable weight, width, and other design axes.',
};
