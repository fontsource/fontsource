import { join } from 'node:path';

import type { UnicodeSet } from '@ayuhito/unicode-set';
import {
	languageCatalogSchema,
	subsetDefinitionSchema,
} from '@fontsource-utils/formats/family';
import { languageRequirements } from '@fontsource-utils/providers/languages';

import { automaticScripts, languageScript } from './build/selection.ts';
import { registryData } from './data.ts';
import { readJson } from './shared.ts';

// The CLI embeds the exact inputs needed for local automatic subsetting.
const scripts = automaticScripts();
const definitions: Record<string, { id: string; unicodeRange: string }> = {};
for (const id of [
	...Object.values(scripts),
	'latin-ext',
	'cyrillic-ext',
	'greek-ext',
	'vietnamese',
	'symbols',
]) {
	const { unicodeRange } = subsetDefinitionSchema.parse(
		await readJson(join(registryData, 'subsets', `${id}.json`)),
	);
	definitions[id] = { id, unicodeRange };
}

const catalog = languageCatalogSchema.parse(
	await readJson(join(registryData, 'languages.json')),
);
const languages: Record<string, { requiredCodepoints: number[] }> = {};
// Only script membership matters here. If a face satisfies a stricter
// requirement, it already satisfies the smaller one for the same script.
const byScript = Object.groupBy(languageRequirements(catalog), ({ id }) =>
	languageScript(id),
);
for (const script of Object.keys(scripts)) {
	const candidates = byScript[script] ?? [];
	const kept: UnicodeSet[] = [];
	for (const { id, points, required } of candidates.sort(
		(a, b) => a.points.length - b.points.length,
	)) {
		if (!kept.some((other) => required.isSupersetOf(other))) {
			kept.push(required);
			languages[id] = { requiredCodepoints: points };
		}
	}
}

export default { definitions, languages };
