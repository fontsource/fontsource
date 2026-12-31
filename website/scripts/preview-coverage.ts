import { globSync, readFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';

import { UnicodeSet } from '@ayuhito/unicode-set';
import * as css from '@ayuhito/unicode-set/css';
import {
	deprecationRegistrySchema,
	type Family,
	type FamilyDistribution,
	familyDistributionSchema,
	familySchema,
	type LanguageCatalog,
	languageCatalogSchema,
} from '@fontsource-utils/formats/family';
import { previewLanguage } from '@fontsource-utils/registry/preview';
import { z } from 'zod';

import type { PreviewIndex } from '../app/features/discovery/automatic-preview.ts';
import {
	type DiscoveryCoverage,
	type DiscoveryNames,
	discoveryLanguages,
} from '../app/utils/discovery-languages.ts';
import {
	alternativeTargetIds,
	getFontAlternatives,
} from '../app/utils/font-alternatives.ts';
import { sourceKey } from '../app/utils/language/source-key.server.ts';
import { catalogTitle, englishTitle } from '../app/utils/language/specimens.ts';
import { previewText } from '../app/utils/preview-text.ts';
import {
	findUnmappedCharacters,
	getRegistryCharacterGroups,
	getSupportedPreviewFallback,
	isRegistryTextSupported,
} from '../app/utils/registry.ts';
import { type RetiredSearchFamily, scriptNames } from '../app/utils/search.ts';

export function discoveryFallback(
	font: Pick<Family, 'family' | 'languages' | 'primaryScript'>,
	common: UnicodeSet,
) {
	if (isRegistryTextSupported(previewText.language.fallback, common)) {
		return;
	}
	if (
		font.languages.includes('en_Latn') &&
		isRegistryTextSupported(englishTitle, common)
	) {
		return englishTitle;
	}
	// Symbol fonts can mix digits, punctuation and private-use glyphs.
	const sample =
		font.primaryScript === 'Zsym'
			? getRegistryCharacterGroups(common).all.slice(0, 12).join('')
			: getSupportedPreviewFallback(font.family, common);
	return sample && isRegistryTextSupported(sample, common) ? sample : undefined;
}

// The browser tries both the original spelling and its NFC equivalent.
function sampleCharacters(text?: string) {
	if (!text || text === previewText.language.fallback) {
		return '';
	}
	return [...new Set(text + text.normalize())].join('');
}

// The build only uses source hashes and ranges, not full font inspections.
const source = familySchema.shape.sources.element.shape;
const previewFamilySchema = z.object({
	...familySchema.pick({
		family: true,
		status: true,
		displayName: true,
		languages: true,
		primaryScript: true,
		primaryLanguage: true,
		sampleText: true,
		previewSubset: true,
	}).shape,
	sources: z
		.array(
			z.object({
				sha256: source.sha256,
				inspection: z.object({
					unicodeRange: source.inspection.shape.unicodeRange,
				}),
			}),
		)
		.min(1),
});

function catalogCharacters(languages: LanguageCatalog) {
	const samples = new Map<string, string>();
	for (const [id, language] of Object.entries(languages)) {
		samples.set(
			id,
			sampleCharacters(catalogTitle(id) ?? language.sampleText?.short),
		);
	}

	return (
		font: z.infer<typeof previewFamilySchema>,
		{ characters }: FamilyDistribution,
	) => {
		const texts = font.languages.map((id) => samples.get(id));
		if (!font.languages.length) {
			const recommended = previewLanguage(font, languages);
			if (recommended) {
				texts.push(samples.get(recommended));
			}
		}
		if (characters !== 'all') {
			for (const { id } of characters.subsets) {
				texts.push(sampleCharacters(previewText.language.subsets[id]));
			}
		}
		return texts.join('');
	};
}

const registry = new URL('../../registry/data/', import.meta.url);

function readJson<T>(schema: { parse: (input: unknown) => T }, file: URL): T {
	return schema.parse(JSON.parse(readFileSync(file, 'utf8')));
}

export function previewCoverage() {
	const table: Record<string, string> = {};
	const deprecations = readJson(
		deprecationRegistrySchema,
		new URL('deprecations.json', registry),
	);
	const replacements: Record<string, RetiredSearchFamily> = {};
	const previews: PreviewIndex = { fallbacks: {}, missing: {} };
	const languages = readJson(
		languageCatalogSchema,
		new URL('languages.json', registry),
	);
	const charactersFor = catalogCharacters(languages);
	const labels: Record<string, string> = {};
	for (const { id, label } of Object.values(discoveryLanguages)) {
		if (!id) {
			continue;
		}
		if (
			!languages[id] ||
			!(catalogTitle(id) || languages[id].sampleText?.short)
		) {
			throw new Error(`Missing discovery language or preview: ${id}`);
		}
		if (label) {
			labels[id] = label;
		}
	}
	const languageNames: DiscoveryNames = {};
	for (const [id, { name, preferredName, autonym, script }] of Object.entries(
		languages,
	)) {
		languageNames[id] = {
			names: [labels[id], preferredName, name, autonym].filter(
				(term): term is string => Boolean(term),
			),
			script: scriptNames.of(script),
		};
	}
	const missingAlternatives = alternativeTargetIds();
	const families: string[] = [];
	const membership: Record<string, number[]> = {};
	const cwd = new URL('families/', registry);
	for (const file of globSync('*/*/family.json', { cwd })) {
		const path = new URL(file, cwd);
		const font = readJson(previewFamilySchema, path);
		const distribution = readJson(
			familyDistributionSchema,
			new URL('distribution.json', path),
		);
		const { sources } = font;
		const ranges = new Set(
			sources.map((source) => source.inspection.unicodeRange),
		);
		const sets = [...ranges].map((range) => css.parse(range));
		const common = sets.reduce((a, b) => a.intersection(b));
		const id = basename(dirname(file));
		const retirement = deprecations[id];
		if (!retirement?.retired) {
			if (font.status === 'active') {
				missingAlternatives.delete(id);
			}
			// Deprecated families stay searchable until retirement.
			for (const name of [id, font.family, font.displayName]) {
				if (name && getFontAlternatives(name)) {
					throw new Error(
						`Search alternatives would override a catalog font: ${name}`,
					);
				}
			}
		}
		if (retirement?.retired && retirement.replacements?.length) {
			for (const name of [font.family, font.displayName ?? font.family]) {
				replacements[name.toLowerCase()] = {
					id,
					family: font.family,
					replacements: retirement.replacements,
				};
			}
		}
		const index = families.length;
		families.push(id);
		for (const language of font.languages) {
			membership[language] ??= [];
			membership[language].push(index);
		}
		const sample = discoveryFallback(font, common);
		if (sample) {
			previews.fallbacks[id] = sample;
		}

		// Cards only need the missing characters, not entire font ranges.
		const unmapped = findUnmappedCharacters(
			charactersFor(font, distribution),
			common,
		);
		if (unmapped.length) {
			previews.missing[id] = unmapped.join('');
		}
		// Family pages already have one source's coverage. Only send the difference.
		if (sources.length > 1) {
			table[sourceKey(sources)] =
				sets.length === 1
					? ''
					: css.format(UnicodeSet.unionAll(sets).difference(common));
		}
	}
	if (missingAlternatives.size) {
		throw new Error(
			`Missing or inactive font alternatives: ${[...missingAlternatives].join(', ')}`,
		);
	}

	// Languages often cover identical families. Store their positions once,
	// rather than embedding every family's full language list in the worker.
	const groups = new Map<string, DiscoveryCoverage['groups'][number]>();
	for (const [id, members] of Object.entries(membership)) {
		const key = members.join(',');
		const group = groups.get(key) ?? { languages: [], members };
		group.languages.push(id);
		groups.set(key, group);
	}
	return {
		table,
		previews,
		replacements,
		languageNames,
		coverage: { families, groups: [...groups.values()] },
	};
}
