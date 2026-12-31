interface DiscoveryContent {
	description: string;
	intro: string;
}

export const tagDiscoveryContent: Record<
	string,
	DiscoveryContent & { aliases?: string[]; specimen?: string }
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
	'expressive/cute': {
		description:
			'Preview free cute fonts for stickers, invitations and playful titles. Compare rounded letters and handwritten styles, then download for desktop or web.',
		intro:
			'Try a name or a short greeting. Look for rounded corners, bouncy baselines and open shapes that still read clearly at sticker size.',
	},
	'expressive/vintage': {
		description:
			'Explore free vintage and retro fonts for posters, packaging and signage. Compare lettering with your own text.',
		intro:
			'Try a shop name in capitals, then in mixed case. Compare the width of the letters and the details that give each design its period feel.',
	},
	'sans/geometric': {
		description:
			'Compare free geometric sans serif fonts for logos, headings and interfaces. Preview rounded shapes, letter spacing and weights.',
		intro:
			'Compare the circles in “o” and “e” and the angles in “A” and “V”. Try a short headline, then check how easily you can read a smaller paragraph.',
	},
	'sans/neo-grotesque': {
		description:
			'Compare free neo-grotesque sans serif fonts for apps, signs and everyday text.',
		intro:
			'Try an interface label with a date or price. Check how well you can tell I, l and 1 apart at small sizes.',
	},
	'special-use/barcode': {
		description:
			'Compare free barcode fonts for Code 39, Code 128 and EAN labels. Check the encoding requirements before printing.',
		intro:
			'Choose the barcode standard your scanner expects. Some formats need encoded input or a checksum, so test the printed result with a scanner.',
	},
	'theme/pixel': {
		description:
			'Preview free pixel fonts for games and retro interfaces. Compare letters, numbers and symbols at small sizes.',
		intro:
			'Try a score, a menu label or a line of dialogue. Compare sizes to see where the pixel grid stays sharp.',
	},
	'theme/brush': {
		description:
			'Browse free brush fonts for bold lettering, posters and signatures. Compare painted strokes and script styles.',
		intro:
			'Use a short phrase to compare the stroke edges and the way letters join. Keep script spacing close to preserve the brush movement.',
	},
	'theme/blackletter': {
		description:
			'Explore free blackletter and Gothic fonts for headings, certificates and decorative initials.',
		intro:
			'Compare ornate capitals with the tighter rhythm of lowercase letters. Try a short title before committing to a full line.',
	},
	'script/formal': {
		description:
			'Preview free formal script fonts for wedding invitations and calligraphy. Try your own names and dates.',
		intro:
			'Set two names together to check where flourishes meet. Leave room for loops above and below the line.',
	},
	'script/handwritten': {
		description:
			'Find free handwritten fonts for personal notes, captions and signatures. Preview your text and download a family.',
		intro:
			'Try a sentence with repeated letters. Compare the slant, spacing and loops to find a natural handwriting style.',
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
			'Try your signature or a short note. Compare the joins in cursive scripts with the spacing of separate handwritten letters.',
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
