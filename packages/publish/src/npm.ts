import {
	fetchRegistryInput,
	npmOrigin,
} from '@fontsource-utils/registry-client';
import { z } from 'zod';

import { ArchiveIntegritySchema, PackageSchema } from './baseline.ts';

const NpmPackageSchema = PackageSchema.extend({
	dist: z.object({ integrity: ArchiveIntegritySchema }).optional(),
});

export function retirementMessage(id: string, names: string[]) {
	const recommendation = names.length
		? ` Use ${names.join(' or ')} instead.`
		: '';
	return `This family will no longer receive updates.${recommendation} https://fontsource.org/fonts/${id}`;
}

// Only replace a warning we can reproduce exactly, including its family URL.
function managedWarning(name: string, warning: string) {
	const suggestions =
		warning.match(/@fontsource(?:-variable)?\/[a-z0-9]+(?:-[a-z0-9]+)*/g) ?? [];
	return warning === retirementMessage(name.split('/')[1], suggestions);
}

// Read the full packument: "latest" cannot tell us about older versions or prereleases.
const Warnings = z.object({
	name: PackageSchema.shape.name,
	versions: z.record(
		z.string(),
		z.object({ deprecated: z.string().optional() }),
	),
});

export async function needsDeprecation({
	name,
	message,
}: {
	name: string;
	message: string;
}) {
	const response = await fetchRegistryInput(
		new URL(`${npmOrigin}/${name.replace('/', '%2f')}`),
		{ redirect: 'error' },
	);
	if (!response.ok) {
		throw new Error(
			`Cannot read warnings for ${name}: npm returned ${response.status}`,
		);
	}
	const pack = Warnings.parse(await response.json());
	const versions = Object.values(pack.versions);
	if (pack.name !== name || !versions.length) {
		throw new Error(`Invalid npm package: ${name}`);
	}
	let pending = false;
	for (const { deprecated } of versions) {
		if (deprecated === message) {
			continue;
		}
		if (deprecated && !managedWarning(name, deprecated)) {
			throw new Error(
				`Review existing npm warning for ${name} before retiring it`,
			);
		}
		pending = true;
	}
	return pending;
}

// Only an explicit 404 means that an immutable version is free.
export async function npmPackage(name: string, version: string) {
	const response = await fetchRegistryInput(
		new URL(`${npmOrigin}/${name}/${version}`),
		{ redirect: 'error' },
	);
	if (response.status === 404) {
		return;
	}
	if (!response.ok) {
		throw new Error(
			`Cannot resolve ${name}@${version}: npm returned ${response.status}`,
		);
	}
	const published = NpmPackageSchema.parse(await response.json());
	if (
		published.name !== name ||
		(version !== 'latest' && published.version !== version)
	) {
		throw new Error(`npm package identity mismatch for ${name}@${version}`);
	}
	return published;
}
