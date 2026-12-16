// Newlines and tabs lay out text; they aren't requested glyphs.
export const textCodepoints = (text: string) => {
	const characters = new Set(text);
	characters.delete('\r');
	characters.delete('\n');
	characters.delete('\t');
	return Array.from(characters, (character) => character.codePointAt(0) ?? 0);
};

export const webfontUrl = (path: string, filename: string) =>
	`${path.trim().replace(/\/$/, '') || '.'}/${filename}`;

export const formatFileSize = (bytes: number): string => {
	if (bytes === 0) {
		return '0 bytes';
	}

	const k = 1024;
	const sizes = ['bytes', 'KB', 'MB', 'GB'];

	const i = Math.floor(Math.log(bytes) / Math.log(k));
	return `${Number.parseFloat((bytes / k ** i).toFixed(2))} ${sizes[i]}`;
};
