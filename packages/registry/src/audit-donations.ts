import type { Family } from '@fontsource-utils/formats/family';
import { z } from 'zod';

import { forEachConcurrent } from './concurrency.ts';

// Only contact reviewed hosts from CI. Never follow a redirect or send credentials.
const hosts = new Set([
	'buymeacoffee.com',
	'fonts.floriankarsten.com',
	'github.com',
	'give.sil.org',
	'juliamono.netlify.app',
	'opencollective.com',
	'p.ecpay.com.tw',
	'paypal.me',
	'protesilaos.com',
	'randommaerks.github.io',
	'rsms.me',
	's-a.github.io',
	'www.brailleinstitute.org',
	'www.buymeacoffee.com',
	'www.paypal.me',
	'www.suonmaysophanith.com',
]);

async function checkDestination(destination: string) {
	const url = new URL(destination);
	if (
		url.protocol !== 'https:' ||
		!hosts.has(url.host) ||
		url.username ||
		url.password
	) {
		return 'Review host';
	}
	try {
		const response = await fetch(url, {
			redirect: 'manual',
			signal: AbortSignal.timeout(15000),
		});
		await response.body?.cancel();
		return response.ok ? undefined : `HTTP ${response.status}`;
	} catch {
		return 'Request failed';
	}
}

const fundingResponse = z.object({
	data: z.record(
		z.string(),
		z
			.object({
				fundingLinks: z.array(z.object({ platform: z.string() })),
			})
			.nullable(),
	),
	errors: z.array(z.object({ type: z.literal('NOT_FOUND') })).optional(),
});

export async function auditDonations(
	families: { key: string; project: NonNullable<Family['project']> }[],
	token: string,
) {
	const destinations = new Map<string, string[]>();
	const repositories = new Map<string, string[]>();
	for (const { key, project } of families) {
		const repository =
			/^https:\/\/(?:www\.)?github\.com\/([\w.-]+\/[\w.-]+?)\/?$/i.exec(
				project.repository,
			)?.[1];
		if (project.donation) {
			const { url } = project.donation;
			destinations.set(url, [...(destinations.get(url) ?? []), key]);
		} else if (repository) {
			repositories.set(repository, [
				...(repositories.get(repository) ?? []),
				key,
			]);
		}
	}
	const issues: string[] = [];
	await forEachConcurrent(
		[...destinations],
		async ([url, keys]) => {
			const issue = await checkDestination(url);
			if (issue) {
				issues.push(`- ${issue}: ${keys.join(', ')}`);
			}
		},
		3,
	);

	const leads: string[] = [];
	const repos = [...repositories];
	for (let start = 0; start < repos.length; start += 50) {
		const batch = repos.slice(start, start + 50);
		const fields = batch.map(([repo], i) => {
			const [owner, name] = repo.split('/');
			return `r${i}: repository(owner:"${owner}", name:"${name}") { fundingLinks { platform } }`;
		});
		const response = await fetch('https://api.github.com/graphql', {
			method: 'POST',
			redirect: 'error',
			headers: {
				Authorization: `Bearer ${token}`,
				'Content-Type': 'application/json',
			},
			body: JSON.stringify({ query: `{ ${fields.join(' ')} }` }),
			signal: AbortSignal.timeout(30000),
		});
		if (!response.ok) {
			throw new Error(`GitHub funding lookup: HTTP ${response.status}`);
		}
		const { data } = fundingResponse.parse(await response.json());
		for (const [i, [repo, keys]] of batch.entries()) {
			const result = data[`r${i}`];
			if (!result) {
				issues.push(`- Repository unavailable: ${repo}`);
			} else if (result.fundingLinks.length) {
				leads.push(
					`- [${repo}](https://github.com/${repo}): ${keys.join(', ')}`,
				);
			}
		}
	}
	return [
		'# Donation audit',
		`Checked ${destinations.size} destinations and ${repos.length} GitHub repositories without a donation for at least one family.`,
		'',
		'## Needs review',
		...issues.sort(),
		'',
		'## Funding leads',
		'Verify the recipient and invitation for each family before adding a link. No records were changed.',
		'',
		...leads,
		'',
	].join('\n');
}
