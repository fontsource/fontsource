import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

import { familySchema } from '@fontsource-utils/formats/family';
import { IdSchema, Sha256Schema } from '@fontsource-utils/formats/views';
import { normalizeText } from '@fontsource-utils/providers/candidate';
import { parse } from 'smol-toml';
import { z } from 'zod';

import { forEachConcurrent } from './concurrency.ts';
import { listFamilyKeys, parseFamilyKey, readJson } from './data.ts';
import { canonicalJson, compareStrings, sha256 } from './shared.ts';

export const rfnDirectory = 'rfn';

const label = z.string().trim().min(1);
const grantSchema = z.strictObject({
	id: z.string().regex(/^RFN-[0-9]{4,}$/),
	holder: label,
	granted: z.iso.date(),
	reservedNames: z.array(label).min(1),
	families: z
		.record(z.string(), Sha256Schema)
		.refine(
			(families) => Object.keys(families).length > 0,
			'List at least one family',
		),
});

type Grants = Map<string, z.infer<typeof grantSchema>[]>;

export function readGrants(
	paths: readonly string[],
	read: (path: string) => string,
) {
	const ids = new Set<string>();
	const grants: Grants = new Map();
	for (const path of paths) {
		if (
			path === `${rfnDirectory}/README.md` ||
			path === `${rfnDirectory}/_example.toml`
		) {
			continue;
		}
		const slug = basename(path, '.toml');
		if (
			path !== `${rfnDirectory}/${slug}.toml` ||
			!IdSchema.safeParse(slug).success
		) {
			throw new Error(`Unexpected RFN file: ${path}`);
		}
		try {
			const grant = grantSchema.parse(parse(read(path)));
			if (ids.has(grant.id)) {
				throw new Error(`Duplicate grant ${grant.id}`);
			}
			ids.add(grant.id);
			for (const key of Object.keys(grant.families)) {
				parseFamilyKey(key);
				const entries = grants.get(key) ?? [];
				entries.push(grant);
				grants.set(key, entries);
			}
		} catch (cause) {
			throw new Error(`Invalid RFN grant: ${path}`, { cause });
		}
	}
	return grants;
}

// OFL boilerplate mentions RFNs even when no name is reserved. There can
// be several notices (and license bodies) in a single distribution.
function mentionsRfn(text: string) {
	const notices = text
		.replace(/\s+/g, ' ')
		.replace(/\bPREAMBLE\b.*?OTHER DEALINGS IN THE FONT SOFTWARE\./gi, '');
	return /\breserved\s+(?:font\s+)?(?:family\s+)?names?\b|\brfns?\b/i.test(
		notices,
	);
}

const noticeSchema = z.object({
	family: familySchema.shape.family,
	displayName: familySchema.shape.displayName,
	license: familySchema.shape.license,
	project: familySchema.shape.project,
});

interface Review {
	key: string;
	status: 'candidate' | 'no-signal' | 'unlisted' | 'recorded' | 'recheck';
	grants: string[];
	fingerprint?: string;
}

async function review(
	key: string,
	grants: Grants,
	directory?: string,
	submission?: string,
): Promise<Review> {
	const entries = grants.get(key) ?? [];
	const ids = entries.map(({ id }) => id).sort();
	if (!directory) {
		return { key, status: 'unlisted', grants: ids };
	}
	const { family, displayName, license, project } = submission
		? noticeSchema
				.extend({ id: z.literal(submission) })
				.parse(await readJson(join(directory, 'metadata.json')))
		: noticeSchema.parse(await readJson(join(directory, 'family.json')));
	const text = normalizeText(
		await readFile(join(directory, 'license.txt'), 'utf8'),
	);
	// Version and download URL changes alone do not change a grant's scope.
	const fingerprint = sha256(
		canonicalJson({
			key,
			family,
			displayName,
			repository: project?.repository,
			license: license.id,
			attribution: license.attribution,
			text,
		}),
	);
	const ofl = license.id.includes('OFL-1.1');
	const candidate =
		ofl && (mentionsRfn(text) || mentionsRfn(license.attribution ?? ''));
	let status: Review['status'] = candidate ? 'candidate' : 'no-signal';
	if (entries.length) {
		status =
			ofl && entries.every((grant) => grant.families[key] === fingerprint)
				? 'recorded'
				: 'recheck';
	}
	return { key, status, grants: ids, fingerprint };
}

export function auditSubmission(
	repository: string,
	grants: Grants,
	id: string,
) {
	const directory = join(repository, 'sources', IdSchema.parse(id));
	return review(`fontsource/${id}`, grants, directory, id);
}

export async function auditRfn(
	root: string,
	grants: Grants,
	selected: string[],
) {
	const keys = new Set(await listFamilyKeys(root));
	const families = selected.length
		? new Set(selected)
		: keys.union(new Set(grants.keys()));
	const rows: Review[] = [];
	await forEachConcurrent([...families], async (key) => {
		if (!keys.has(key) && !grants.has(key)) {
			throw new Error(`Unknown family: ${key}`);
		}
		const directory = keys.has(key) ? join(root, 'families', key) : undefined;
		const row = await review(key, grants, directory);
		if (selected.length || row.status !== 'no-signal') {
			rows.push(row);
		}
	});
	return rows.sort((a, b) => compareStrings(a.key, b.key));
}
