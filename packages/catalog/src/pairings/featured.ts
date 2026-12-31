export type Scene = 'Website' | 'Article' | 'Product' | 'Code';

// Reviewed combinations are directional: heading, body, then heading weight.
// Keep the editorial rationale here, never in API responses or public samples.
function pair(
	heading: string,
	body: string,
	weight: number,
	scene: Scene,
	language = 'en',
) {
	return { heading, body, weight, scene, language };
}
export const recipes = [
	// The soft curves of Fraunces stand out against Inter’s compact, straight-sided letters.
	pair('fraunces', 'inter', 600, 'Website'),
	// Give Bricolage Grotesque room for its wide, irregular letters. DM Sans keeps the smaller lines even.
	pair('bricolage-grotesque', 'dm-sans', 800, 'Website'),
	// DM Serif Display has a strong contrast between thick and thin strokes. Work Sans holds a steadier weight below.
	pair('dm-serif-display', 'work-sans', 400, 'Website'),
	// Look at the fine crossbars in Newsreader next to the more even strokes of Public Sans.
	pair('newsreader', 'public-sans', 600, 'Article'),
	// Cormorant’s thin strokes need room. Use it large, then let the taller lowercase of Plus Jakarta Sans carry the paragraphs.
	pair('cormorant-garamond', 'plus-jakarta-sans', 600, 'Article'),
	// Lora’s curves look brushed by hand. The round letters in Poppins follow a much more regular shape.
	pair('lora', 'poppins', 600, 'Article'),
	// Rubik’s rounded corners show best in bold. Karla’s open spacing keeps the smaller letters distinct.
	pair('rubik', 'karla', 700, 'Product'),
	// Space Grotesk squares off its curves where DM Sans keeps them round.
	pair('space-grotesk', 'dm-sans', 600, 'Product'),
	// Barlow Condensed fits more letters on one line. Roboto gives the smaller text more space.
	pair('barlow-condensed', 'roboto', 700, 'Product'),
	// Inter keeps headings compact. JetBrains Mono gives each character equal space, useful for aligning code.
	pair('inter', 'jetbrains-mono', 700, 'Code'),
	// Both Fira families have tall lowercase letters. Switching to fixed spacing sets code apart from prose.
	pair('fira-sans', 'fira-code', 600, 'Code'),
	// Geist Mono aligns columns of code while keeping the letter shapes familiar from Geist.
	pair('geist', 'geist-mono', 600, 'Code'),
	// Use Playfair Display large enough to see its fine strokes. Source Sans 3 stays clear at small sizes.
	pair('playfair-display', 'source-sans-3', 600, 'Website'),
	// Lato echoes the curves of Ibarra Real Nova without the fine joins and flared serifs.
	pair('ibarra-real-nova', 'lato', 600, 'Website'),
	// Anton comes in one dense weight. Pair its tall, narrow letters with more generous spacing in the body.
	pair('anton', 'outfit', 400, 'Website'),
	// Look at the three o’s in “outdoors”. Their nearly circular shape gives Manrope a geometric rhythm.
	pair('manrope', 'inter', 700, 'Product'),
	// Oswald fits long titles into narrow spaces. Roboto gives the smaller letters more width.
	pair('oswald', 'roboto', 600, 'Product'),
	// Montserrat’s geometric shapes contrast with the changing stroke widths in Source Serif 4.
	pair('montserrat', 'source-serif-4', 700, 'Article'),
	// Look for the uneven serifs in Literata and the simpler, rounder forms in Figtree.
	pair('literata', 'figtree', 600, 'Website'),
	// Raleway’s crossing strokes catch the eye at large sizes. Merriweather has broad, sturdy lowercase letters.
	pair('raleway', 'merriweather', 700, 'Article'),
	// Spectral’s wide letters and angled serifs open up the spacing below a narrow headline.
	pair('archivo-narrow', 'spectral', 700, 'Article'),
	// The two Plex families share the same curves. The even spacing of Plex Mono sets code apart.
	pair('ibm-plex-sans', 'ibm-plex-mono', 600, 'Code'),
	// Inter Tight saves space in headings. Source Code Pro gives every letter and digit the same width.
	pair('inter-tight', 'source-code-pro', 700, 'Code'),
	// Bebas Neue fits a short, all-caps message in tight space. Karla’s wider lowercase opens the layout back up.
	pair('bebas-neue', 'karla', 400, 'Website'),
	// Bitter’s heavy serifs frame each letter. Open Sans leaves more white space inside the smaller forms.
	pair('bitter', 'open-sans', 700, 'Website'),
	// The narrow, delicate Instrument Serif leaves room for a long title. Outfit sets the supporting line in broad, even forms.
	pair('instrument-serif', 'outfit', 400, 'Website'),
	// Bodoni Moda’s hairlines need a large setting. Figtree’s more even strokes hold up in small print.
	pair('bodoni-moda', 'figtree', 600, 'Website'),
	// The wide bowls of Plus Jakarta Sans contrast with the angled strokes and flowing serifs in Lora.
	pair('plus-jakarta-sans', 'lora', 700, 'Article'),
	// Cinzel sets the title in carved capitals. Alegreya brings a flowing lowercase to the paragraph.
	pair('cinzel', 'alegreya', 600, 'Website'),
	// The Source superfamily keeps a familiar rhythm while the serifs distinguish the lead from the supporting text.
	pair('source-serif-4', 'source-sans-3', 600, 'Article'),
	// Both Alegreya families have a calligraphic slant. The serifs give the paragraph more detail.
	pair('alegreya-sans', 'alegreya', 700, 'Article'),
	// Compare Zen Maru Gothic’s rounded corners with the fine horizontal strokes in BIZ UDPMincho.
	pair('zen-maru-gothic', 'biz-udpmincho', 700, 'Article', 'ja'),
	// Kaisei Opti has fine, tapered strokes. Shippori Antique keeps the smaller kana clear beside dense kanji.
	pair('kaisei-opti', 'shippori-antique', 700, 'Website', 'ja'),
	// Gowun Batang has brush-like endings. LINE Seed Sans KR leaves clear spaces inside small syllable blocks.
	pair('gowun-batang', 'line-seed-sans-kr', 700, 'Article', 'ko'),
	// Nanum Gothic gives the title a solid weight. Nanum Myeongjo has finer strokes and more open spaces.
	pair('nanum-gothic', 'nanum-myeongjo', 800, 'Article', 'ko'),
	// Save Ma Shan Zheng’s sweeping strokes for short titles. ZCOOL XiaoWei works best in a short supporting line.
	pair('ma-shan-zheng', 'zcool-xiaowei', 400, 'Website', 'zh-Hans'),
	// The two Plex families share proportions while giving Arabic and Latin their own letterforms.
	pair('ibm-plex-sans-arabic', 'ibm-plex-sans', 600, 'Website', 'ar-en'),
	// Use Amiri’s calligraphic forms at display size. Give its marks space above the line and set the body in the more uniform Cairo.
	pair('amiri', 'cairo', 700, 'Article', 'ar'),
	// Kufam’s angular joins contrast with the flowing line of Markazi Text. Leave space for marks between lines.
	pair('kufam', 'markazi-text', 700, 'Article', 'ar'),
	// Frank Ruhl Libre puts more weight on horizontal strokes. IBM Plex Sans Hebrew evens out that contrast.
	pair('frank-ruhl-libre', 'ibm-plex-sans-hebrew', 700, 'Article', 'he'),
	// The two Noto families share script proportions. Compare the headline contrast with the simpler strokes below.
	pair('noto-serif-devanagari', 'noto-sans-devanagari', 600, 'Article', 'hi'),
	// Use size rather than synthetic bold to bring out Tiro’s stroke contrast. Mukta keeps a steadier weight below.
	pair('tiro-devanagari-sanskrit', 'mukta', 400, 'Article', 'hi'),
	// Compare the dark headline in Noto Serif Bengali with the even strokes in Hind Siliguri. Leave room for signs below the line.
	pair('noto-serif-bengali', 'hind-siliguri', 700, 'Article', 'bn'),
	// Catamaran echoes the curves in Noto Serif Tamil with more even strokes at reading size.
	pair('noto-serif-tamil', 'catamaran', 700, 'Website', 'ta'),
	// The two Ethiopic faces share proportions. Look for the flared ends that distinguish the serif.
	pair('noto-serif-ethiopic', 'noto-sans-ethiopic', 700, 'Article', 'am'),
	// The Georgian serif emphasizes the loops. The matching sans keeps the rounded shapes but evens out the strokes.
	pair('noto-serif-georgian', 'noto-sans-georgian', 700, 'Article', 'ka'),
	// Cormorant’s light hairlines contrast with Inter’s sturdy lowercase. Both have Cyrillic faces for this Ukrainian sample.
	pair('cormorant-garamond', 'inter', 600, 'Article', 'uk'),
	// Commissioner sets the title in broad strokes. Leave room above the finer letters in Source Serif 4 for marks on ї and й.
	pair('commissioner', 'source-serif-4', 700, 'Article', 'uk'),
	// Round geometric headings counter the varied strokes of the text serif. Leave extra space for Vietnamese tone marks.
	pair('plus-jakarta-sans', 'source-serif-4', 600, 'Article', 'vi'),
	// Be Vietnam Pro keeps stacked accents distinct. Give Literata enough line spacing for the same marks in paragraphs.
	pair('be-vietnam-pro', 'literata', 700, 'Article', 'vi'),
];
