import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { type Family, familySchema } from '@fontsource-utils/formats/family';
import { IdSchema, RfnReferenceSchema } from '@fontsource-utils/formats/views';
import {
	type GitSnapshot,
	openGitSnapshot,
	runGitText,
} from '@fontsource-utils/git';
import { parseSubmission } from '@fontsource-utils/providers/submissions';
import { parse, TomlError } from 'smol-toml';
import { z } from 'zod';

import { forEachConcurrent } from './concurrency.ts';
import { listFamilyKeys, parseFamilyKey, readJson } from './data.ts';
import { compareStrings } from './shared.ts';

const label = z.string().trim().min(1);
const families = z
	.array(label)
	.min(1)
	.refine((keys) => {
		try {
			for (const key of keys) {
				parseFamilyKey(key);
			}
		} catch {
			return false;
		}
		return new Set(keys).size === keys.length;
	}, 'Expected distinct provider/family keys');
const grantSchema = z.strictObject({
	status: z.literal('approved'),
	holder: label,
	granted: z.iso.date(),
	reservedNames: z.array(label).min(1),
	families,
	sent: z.iso.date().optional(),
});
// Only the original, complete grant format can omit status in older snapshots.
const legacyGrant = grantSchema.omit({ status: true, sent: true });
const recordSchema = z.union([
	grantSchema,
	legacyGrant.transform((grant) => ({ ...grant, status: 'approved' as const })),
	z.strictObject({ status: z.enum(['review', 'draft']), families }),
	z.strictObject({
		status: z.literal('pending'),
		sent: z.iso.date(),
		families,
	}),
	z.strictObject({
		status: z.enum(['declined', 'closed']),
		sent: z.iso.date().optional(),
		families,
	}),
	z.strictObject({
		status: z.literal('merged'),
		into: RfnReferenceSchema.shape.agreement,
	}),
]);

type Grant = z.infer<typeof grantSchema> & {
	agreement: string;
	terms?: string;
};
export type Grants = Map<string, Grant[]>;

// A request can predate approval. Later edits must not reset the license baseline.
function firstAgreementCommit(
	repository: string,
	revision: string,
	path: string,
) {
	const history = runGitText(repository, [
		'log',
		'--reverse',
		'--format=%H',
		'--diff-filter=AM',
		'--diff-merges=first-parent',
		'--no-patch',
		'--no-renames',
		revision,
		'--',
		path,
	]);
	for (const commit of history.split('\n')) {
		const text = runGitText(repository, ['show', `${commit}:${path}`]);
		try {
			const record = recordSchema.safeParse(parse(text));
			if (record.success && record.data.status === 'approved') {
				return commit;
			}
		} catch (error) {
			// A corrected syntax error in an older draft is not an approval.
			if (!(error instanceof TomlError)) {
				throw error;
			}
		}
	}
	throw new Error(`Agreement history unavailable: ${path}`);
}

function originalTerms(repository: string, first: string, id: string) {
	const license = `sources/${id}/license.txt`;
	const snapshot = openGitSnapshot(repository, first, [license]);
	return snapshot.paths.includes(license)
		? licenseTerms(snapshot.read(license).toString('utf8'))
		: '';
}

export function readRfnRecords(snapshot: Pick<GitSnapshot, 'paths' | 'read'>) {
	const records = new Map<string, z.infer<typeof recordSchema>>();
	for (const path of snapshot.paths) {
		if (path === 'rfn/README.md' || path === 'rfn/_example.toml') {
			continue;
		}
		const reference = /^rfn\/([^/]+)\.toml$/.exec(path)?.[1];
		if (
			!reference ||
			!RfnReferenceSchema.shape.agreement.safeParse(reference).success ||
			/^RFN-(0000|0\d{4,})$/.test(reference)
		) {
			throw new Error(`Unexpected RFN file: ${path}`);
		}
		try {
			const record = recordSchema.parse(
				parse(snapshot.read(path).toString('utf8')),
			);
			records.set(reference, record);
		} catch (cause) {
			throw new Error(`Invalid RFN record: ${path}`, { cause });
		}
	}
	for (const [reference, record] of records) {
		if (record.status !== 'merged') {
			continue;
		}
		const target = records.get(record.into);
		if (!target || target.status === 'merged') {
			throw new Error(`Invalid RFN merge: ${reference} into ${record.into}`);
		}
	}
	return records;
}

export function readGrants(repository: string, revision: string) {
	const grants: Grants = new Map();
	const snapshot = openGitSnapshot(repository, revision, ['rfn']);
	for (const [agreement, grant] of readRfnRecords(snapshot)) {
		if (grant.status !== 'approved') {
			continue;
		}
		const first = firstAgreementCommit(
			repository,
			revision,
			`rfn/${agreement}.toml`,
		);
		for (const key of grant.families) {
			const { provider, id } = parseFamilyKey(key);
			const entries = grants.get(key) ?? [];
			const terms =
				provider === 'fontsource'
					? originalTerms(repository, first, id)
					: undefined;
			entries.push({ ...grant, agreement, terms });
			grants.set(key, entries);
		}
	}
	return grants;
}

const normalize = (text: string) =>
	text.replace(/\s+/g, ' ').trim().toLowerCase();

// Compare the license independently of copyright years and line wrapping.
function licenseTerms(text: string) {
	return normalize(text).replace(/^(copyright(?: \(c\))?|©)[\s,\d–-]+/, '$1 ');
}

// Ignore the OFL definitions. Unclear notices must not silently extend a grant.
function notice(text: string) {
	return normalize(text).replace(
		/\bpreamble\b.*?other dealings in the font software\./g,
		'',
	);
}
const declaration = /\b(?:reserved (?:font )?(?:family )?names?|rfns?)\b[: ]*/;

function matchesNotice(text: string, grant: Grant) {
	const [owner, names, extra] = text.split(declaration);
	if (extra !== undefined || !names || /\bcopyright\b|©/.test(names)) {
		return false;
	}
	const holder = owner
		.replace(/\([^)]*\)/g, '')
		.replace(/^(?:copyright|©)[\s©,\d–-]*/, '')
		.replace(/[, ]*(?:with)?\s*$/, '');
	if (normalize(holder) !== normalize(grant.holder)) {
		return false;
	}
	const declared = names
		.split(/\.(?: |$)|;| this font software /)[0]
		.split(/,| and /)
		.map((name) => name.replace(/["“”]/g, '').trim());
	const reserved = new Set(grant.reservedNames.map(normalize));
	return (
		reserved.size === grant.reservedNames.length &&
		declared.length === reserved.size &&
		declared.every((name) => reserved.delete(name))
	);
}

type Evidence = Pick<Family, 'license'>;

function matchGrant(entries: Grant[], family: Evidence, text: string) {
	if (family.license.id !== 'OFL-1.1') {
		return;
	}
	const attribution = notice(family.license.attribution ?? '');
	const matches = entries.filter((grant) => {
		return (
			(grant.terms === undefined || grant.terms === licenseTerms(text)) &&
			matchesNotice(notice(text), grant) &&
			(!attribution ||
				attribution === normalize(grant.holder) ||
				matchesNotice(attribution, grant))
		);
	});
	if (matches.length !== 1) {
		return;
	}
	return { agreement: matches[0].agreement };
}

export async function rfnReference(
	directory: string,
	entries: Grant[],
	family: Evidence,
) {
	return matchGrant(
		entries,
		family,
		await readFile(join(directory, 'license.txt'), 'utf8'),
	);
}

interface Review {
	key: string;
	status: 'candidate' | 'no-signal' | 'unlisted' | 'recorded' | 'recheck';
	grants: string[];
}

function review(
	key: string,
	grants: Grants,
	family: Evidence,
	text: string,
): Review {
	const entries = grants.get(key) ?? [];
	const reference = matchGrant(entries, family, text);
	const candidate =
		family.license.id.includes('OFL-1.1') &&
		[notice(text), notice(family.license.attribution ?? '')].some((value) =>
			declaration.test(value),
		);
	return {
		key,
		status: entries.length
			? reference
				? 'recorded'
				: 'recheck'
			: candidate
				? 'candidate'
				: 'no-signal',
		grants: entries.map((entry) => entry.agreement).sort(),
	};
}

export async function auditSubmission(
	repository: string,
	grants: Grants,
	source: string,
) {
	const id = IdSchema.parse(source);
	const directory = join(repository, 'sources', id);
	const metadata = parseSubmission(
		id,
		await readJson(join(directory, 'metadata.json')),
	);
	return review(
		`fontsource/${id}`,
		grants,
		metadata,
		await readFile(join(directory, 'license.txt'), 'utf8'),
	);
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
		if (!keys.has(key)) {
			const entries = grants.get(key);
			if (!entries) {
				throw new Error(`Unknown family: ${key}`);
			}
			rows.push({
				key,
				status: 'unlisted',
				grants: entries.map((entry) => entry.agreement),
			});
			return;
		}
		const directory = join(root, 'families', key);
		const family = familySchema.parse(
			await readJson(join(directory, 'family.json')),
		);
		const row = review(
			key,
			grants,
			family,
			await readFile(join(directory, 'license.txt'), 'utf8'),
		);
		if (selected.length || row.status !== 'no-signal') {
			rows.push(row);
		}
	});
	return rows.sort((a, b) => compareStrings(a.key, b.key));
}
