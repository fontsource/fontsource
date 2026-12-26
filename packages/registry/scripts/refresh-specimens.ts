import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
	familySchema,
	languageCatalogSchema,
	upstreamsSchema,
} from '@fontsource-utils/formats/family';
import { assertGitPathClean, getGitRevision } from '@fontsource-utils/git';
import { parseGoogleLanguage } from '@fontsource-utils/providers/google/metadata';

import { listFamilyKeys, registryData, repositoryRoot } from '../src/data.ts';
import { readJson, writeJson } from '../src/shared.ts';
import { fableSample, googleParagraph } from '../src/specimens.ts';

const [google, fables] = process.argv.slice(2);
const { googleFonts } = upstreamsSchema.parse(
	await readJson(join(registryData, 'upstreams.json')),
);
const fableRevision = '81a72e1eae116aa541e90cda7387077d89b7fd51';
if (
	!google ||
	!fables ||
	getGitRevision(google) !== googleFonts.revision ||
	getGitRevision(fables) !== fableRevision
) {
	throw new Error(
		'Provide pinned checkouts of google/fonts and TakWolf/the-north-wind-and-the-sun (see website/README.md)',
	);
}
const directory = 'lang/Lib/gflanguages/data/languages';
assertGitPathClean(google, directory);
assertGitPathClean(fables, 'texts');
const languages = languageCatalogSchema.parse(
	await readJson(join(registryData, 'languages.json')),
);
const samples: Record<string, { title?: string; paragraph?: string }> = {};
for (const id of Object.keys(languages)) {
	const data = parseGoogleLanguage(
		await readFile(join(google, directory, `${id}.textproto`), 'utf8'),
	);
	if (data.id !== id) {
		throw new Error(`Mismatched Google language ${id}`);
	}
	const text = data.sample_text;
	if (!text) {
		continue;
	}
	const paragraph = googleParagraph(text);
	if (paragraph) {
		samples[id] = { paragraph };
	}
}

// TakWolf/the-north-wind-and-the-sun (CC0). Don't collapse regions, aliases
// or alternate writing systems into unrelated registry entries.
for (const file of await readdir(join(fables, 'texts'))) {
	if (!file.endsWith('.md')) {
		continue;
	}
	const tag = file.slice(0, -3);
	const locale = new Intl.Locale(tag);
	const { language, script } = locale.maximize();
	const id = `${language}_${script}`;
	const record = languages[id];
	if (!record || locale.region || tag.split('-')[0] !== language) {
		continue;
	}
	const source = await readFile(join(fables, 'texts', file), 'utf8');
	const sample = fableSample(tag, source, record, samples[id]?.paragraph);
	if (sample) {
		samples[id] = sample;
	}
}
// Keep only paragraphs the website can recommend. The full upstream catalog
// should not end up in the Worker for the sake of a handful of specimens.
const eligible = new Set<string>(['en_Latn']);
for (const key of await listFamilyKeys(registryData)) {
	const family = familySchema.parse(
		await readJson(join(registryData, 'families', key, 'family.json')),
	);
	if (family.primaryLanguage) {
		eligible.add(family.primaryLanguage);
	}
	if (family.primaryScript && family.primaryScript !== 'Latn') {
		for (const id of family.languages) {
			if (languages[id]?.script === family.primaryScript) {
				eligible.add(id);
			}
		}
	}
}
await writeJson(
	join(repositoryRoot, 'website/app/generated/specimens.json'),
	Object.fromEntries(
		Object.entries(samples).filter(
			([id, sample]) => sample.title || eligible.has(id),
		),
	),
);
