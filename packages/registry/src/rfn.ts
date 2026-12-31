import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { type Family, familySchema } from '@fontsource-utils/formats/family';
import { IdSchema, RfnReferenceSchema } from '@fontsource-utils/formats/views';
import {
	type GitTree,
	openGitSnapshot,
	openGitTree,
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
			return new Set(keys).size === keys.length;
		} catch {
			return false;
		}
	}, 'Expected distinct provider/family keys');
const referenceSchema = RfnReferenceSchema.shape.agreement.refine(
	(id) => !/^RFN-(0000|0\d{4,})$/.test(id),
);
const requestFields = {
	sent: z.iso.date().optional(),
	aliases: z.array(referenceSchema).min(1).optional(),
};
const scopeSchema = z.strictObject({
	families,
	holder: label,
	reservedNames: z.array(label).min(1),
});
const approvalFields = {
	...requestFields,
	status: z.literal('approved'),
	granted: z.iso.date(),
};
const recordSchema = z
	.union([
		z.strictObject({
			...requestFields,
			families,
			status: z.literal('pending'),
		}),
		z.strictObject({ ...approvalFields, ...scopeSchema.shape }),
		z
			.strictObject({
				...approvalFields,
				scopes: z.array(scopeSchema).min(1),
			})
			.transform((record) => ({
				...record,
				families: record.scopes.flatMap((scope) => scope.families),
			}))
			.refine(
				(record) => new Set(record.families).size === record.families.length,
				'A family can appear in only one scope',
			),
	])
	.refine(
		(record) =>
			record.status !== 'approved' ||
			!record.sent ||
			record.sent <= record.granted,
		'Approval predates request',
	);

type Grant = z.infer<typeof scopeSchema> & {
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
			const raw = parse(text);
			if (
				raw.status === undefined &&
				originalGrants.has(rfnTree(repository, commit))
			) {
				raw.status = 'approved';
			}
			const record = recordSchema.safeParse(raw);
			if (record.success && record.data.status === 'approved') {
				return commit;
			}
		} catch (error) {
			// A corrected syntax error in an older request is not an approval.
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

// Scope compatibility to immutable rfn/ trees, not branches or commit dates.
// The original grants predate statuses. The two outreach inventories (#638,
// #639) stored extra references as separate files.
const originalGrants = new Set([
	'9a55f8800c8651b55a456ca3514f2f0db6e5a557',
	'0aaa453778a2631bfc4460a892120ba18c1e71d8',
]);
const oldInventories = new Set([
	'fe93791dc0a4362504e366f8c23b786ba32323bc',
	'eb9d0952f51cc6579b71ea213fda1f48fbb2edff',
]);

function rfnTree(repository: string, revision: string) {
	return runGitText(repository, ['rev-parse', `${revision}:rfn`]);
}

export function readRfnRecords(repository: string, revision: string) {
	return parseRfnRecords(
		repository,
		openGitTree(repository, revision, ['rfn']),
	);
}

function parseRfnRecords(repository: string, snapshot: GitTree) {
	const records = new Map<string, z.infer<typeof recordSchema>>();
	const tree = snapshot.paths.length
		? rfnTree(repository, snapshot.revision)
		: '';
	const oldAliases = new Map<string, string>();
	for (const path of snapshot.paths) {
		if (path === 'rfn/README.md' || path === 'rfn/_example.toml') {
			continue;
		}
		const reference = /^rfn\/([^/]+)\.toml$/.exec(path)?.[1];
		if (!reference || !referenceSchema.safeParse(reference).success) {
			throw new Error(`Unexpected RFN file: ${path}`);
		}
		try {
			const raw = parse(snapshot.read(path).toString('utf8'));
			if (originalGrants.has(tree)) {
				raw.status = 'approved';
			} else if (oldInventories.has(tree)) {
				if (raw.status === 'merged') {
					oldAliases.set(reference, referenceSchema.parse(raw.into));
					continue;
				}
				if (raw.status === 'draft' || raw.status === 'review') {
					raw.status = 'pending';
				}
			}
			records.set(reference, recordSchema.parse(raw));
		} catch (cause) {
			throw new Error(`Invalid RFN record: ${path}`, { cause });
		}
	}
	for (const [alias, reference] of oldAliases) {
		const target = records.get(reference);
		if (!target) {
			throw new Error(`Missing RFN record: ${reference}`);
		}
		target.aliases ??= [];
		target.aliases.push(alias);
	}
	const reserved = new Set(records.keys());
	for (const [reference, record] of records) {
		for (const alias of record.aliases ?? []) {
			if (reserved.has(alias)) {
				throw new Error(
					`Duplicate RFN reference ${alias} in rfn/${reference}.toml`,
				);
			}
			reserved.add(alias);
		}
	}
	return records;
}

export function readGrants(repository: string, revision: string) {
	const grants: Grants = new Map();
	const snapshot = openGitSnapshot(repository, revision, ['rfn']);
	for (const [agreement, grant] of parseRfnRecords(repository, snapshot)) {
		if (grant.status !== 'approved') {
			continue;
		}
		const first = firstAgreementCommit(
			repository,
			revision,
			`rfn/${agreement}.toml`,
		);
		for (const scope of 'scopes' in grant ? grant.scopes : [grant]) {
			for (const key of scope.families) {
				const { provider, id } = parseFamilyKey(key);
				const entries = grants.get(key) ?? [];
				const terms =
					provider === 'fontsource'
						? originalTerms(repository, first, id)
						: undefined;
				entries.push({ ...scope, agreement, terms });
				grants.set(key, entries);
			}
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
	// Some OFL files wrap the copyright notice in a quoted metadata field.
	const unwrapped = text.replace(
		/^copyright: ("copyright [^\n]+?")(?= this font software |$)/,
		(_, quoted: string) => quoted.slice(1, -1).replaceAll('\\"', '"'),
	);
	const [owner, names, extra] = unwrapped.split(declaration);
	if (extra !== undefined || !names || /\bcopyright\b|©/.test(names)) {
		return false;
	}
	const holder = owner
		.replace(/\(c\)/g, '')
		.replace(/\(([^()]*)\)/g, (full, details: string) =>
			details
				.split(' ')
				.every((part) =>
					/^(?:(?:https?:\/\/|www\.)[^\s©()]+|[\w.+-]+@[\w.-]+\.\w+)$/.test(
						part,
					),
				)
				? ''
				: full,
		)
		.replace(/<https:\/\/[^<>\s]+>/g, '')
		.replace(/^(?:copyright|©)[\s©,\d–-]*/, '')
		.replace(/[, ]*(?:with)?\s*$/, '');
	if (
		normalize(holder) !== normalize(grant.holder) &&
		normalize(holder) !== `by ${normalize(grant.holder)}`
	) {
		return false;
	}
	const declared = names
		.split(/\.(?: |$)|;| this font software /)[0]
		.split(/,| and /)
		.map((name) =>
			name
				.trim()
				.replace(/^(?:'([^']+)'|<([^<>]+)>)$/, '$1$2')
				.replace(/["“”]/g, ''),
		);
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
	status:
		| 'candidate'
		| 'review-name'
		| 'review-holder'
		| 'name-mismatch'
		| 'no-signal'
		| 'unlisted'
		| 'recorded'
		| 'recheck';
	grants: string[];
	matchedNames?: string[];
}

type AuditFamily = Pick<Family, 'family' | 'displayName' | 'license'> & {
	status?: Family['status'];
};

// Outreach triage only. Never use these heuristics to recognize a grant.
const reserved = new RegExp(declaration.source, 'i');

function declaredNames(tail: string) {
	const clause = tail
		.split(/\.(?: |$)|;|\bcopyright\b|©|all rights reserved/i)[0]
		.trim();
	// Accept a simple bare name or a list of quoted names. Mixed or broken
	// quoting needs review, not a guess about where a name ends.
	if (/^["'“‘]/.test(clause) && /["'”’]$/.test(clause)) {
		return clause.slice(1, -1).split(/["'”’]\s*,?\s*(?:and\s+)?["'“‘]/i);
	}
	return /[,;&]|\band\b/i.test(clause) ? [] : [clause];
}

function holder(text: string) {
	if ((text.match(/\bcopyright\b\s*©?|©/gi) ?? []).length > 1) {
		return '';
	}
	const label = normalize(text.split(reserved)[0])
		.replace(/^(?:copyright|©)[\s©,]*(?:\(c\))?[\s©,\d–-]*(?:by )?/, '')
		.replace(/\([^)]*\)/g, '')
		.replace(/\s*(?:\bwith|\ball rights reserved\.?)\s*$/, '')
		.replace(/[,. ]+$/, '')
		.trim();
	return /\b(?:authors|and)\b|[,;&|@©]/.test(label) ? '' : label;
}

const words = (name: string): string[] =>
	name
		.normalize('NFKC')
		.replace(/(?<=\p{Ll})(?=\p{Lu})|(?<=\p{L})(?=\p{N})/gu, ' ')
		.toLowerCase()
		.match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];

function screenNames(
	family: AuditFamily,
	text: string,
): Pick<Review, 'status' | 'matchedNames'> {
	const attribution = family.license.attribution ?? '';
	if (
		!family.license.id.includes('OFL-1.1') ||
		![text, attribution].some((value) => declaration.test(notice(value)))
	) {
		return { status: 'no-signal' };
	}
	const header = text
		.replace(/\s+/g, ' ')
		.trim()
		.split(
			/\b(?:this font software|preamble|SIL OPEN FONT LICENSE Version)\b/i,
		)[0];
	const [, tail, extra] = header.split(reserved);
	if (
		!tail ||
		extra !== undefined ||
		family.license.id !== 'OFL-1.1' ||
		family.status === 'deprecated'
	) {
		return { status: 'review-name' };
	}
	const names = declaredNames(tail);
	if (!names.length) {
		return { status: 'review-name' };
	}
	const labels = [family.family, family.displayName ?? family.family].map(
		words,
	);
	const matchedNames: string[] = [];
	let sharedWord = false;
	for (const name of names) {
		const tokens = words(name);
		if (!tokens.length || /["“”@<>]|^['‘]|['’]$/.test(name)) {
			return { status: 'review-name' };
		}
		if (
			labels.some((label) =>
				` ${label.join(' ')} `.includes(` ${tokens.join(' ')} `),
			)
		) {
			matchedNames.push(name);
		}
		sharedWord ||= labels.some((label) =>
			tokens.some((token) => label.includes(token)),
		);
	}
	if (!matchedNames.length) {
		return { status: sharedWord ? 'review-name' : 'name-mismatch' };
	}
	const owner = holder(header);
	if (
		!/^(?:copyright\b|©)/i.test(header) ||
		!owner ||
		(attribution && holder(attribution) !== owner)
	) {
		return { status: 'review-holder', matchedNames };
	}
	return { status: 'candidate', matchedNames };
}

function review(
	key: string,
	grants: Grants,
	family: AuditFamily,
	text: string,
): Review {
	const entries = grants.get(key) ?? [];
	if (!entries.length) {
		return { key, grants: [], ...screenNames(family, text) };
	}
	return {
		key,
		status: matchGrant(entries, family, text) ? 'recorded' : 'recheck',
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
