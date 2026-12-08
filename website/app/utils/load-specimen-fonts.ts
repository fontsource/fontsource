// Measuring text uses normal CSS font matching. FontFaceSet.load instead fetches
// every face whose unicode-range intersects the text, even when ranges overlap.
export const loadSpecimenFonts = async (
	fonts: readonly string[],
	text: string,
) => {
	const context = document.createElement('canvas').getContext('2d');
	if (!context) {
		throw new Error('Unable to measure font preview');
	}
	for (const font of fonts) {
		context.font = font;
		context.measureText(text);
	}
	await document.fonts.ready;
};
