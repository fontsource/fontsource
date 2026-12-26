import { UnicodeSet } from '@ayuhito/unicode-set';
import * as css from '@ayuhito/unicode-set/css';
import { compareStrings } from '@fontsource-utils/formats/content';
import {
	type Family,
	familyIconsSchema,
} from '@fontsource-utils/formats/family';

export function parseIcons(
	path: string,
	contents: string,
	sources: Family['sources'],
	categories?: Map<string, string[]>,
) {
	const icons = contents
		.trim()
		.split(/\r?\n/)
		.map((line, index) => {
			const match = line.match(/^(\S+)\s+([0-9a-fA-F]+)$/);
			if (!match?.[1] || !match[2]) {
				throw new Error(`${path}:${index + 1} is not a codepoint mapping`);
			}
			return {
				name: match[1],
				codepoint: Number.parseInt(match[2], 16),
				categories: categories?.get(match[1]),
			};
		})
		.toSorted(
			(left, right) =>
				compareStrings(left.name, right.name) ||
				left.codepoint - right.codepoint,
		);

	const mappings = familyIconsSchema.shape.icons.parse(icons);
	const points = new UnicodeSet(mappings.map((icon) => icon.codepoint));
	for (const source of sources) {
		const missing = points.difference(
			css.parse(source.inspection.unicodeRange),
		);
		if (missing.size) {
			throw new Error(
				`${path} references ${missing.size} missing glyphs in ${source.path}`,
			);
		}
	}
	return {
		inputModes: familyIconsSchema.shape.inputModes.parse([
			'codepoint',
			'name-ligature',
		]),
		icons: mappings,
	};
}
