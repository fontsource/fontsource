import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';

import { type Family, familySchema } from '@fontsource-utils/formats/family';

import { auditDonations } from '../src/audit-donations.ts';
import { listFamilyKeys, readJson, registryData } from '../src/data.ts';

const token = process.env.GH_TOKEN;
if (!token) {
	throw new Error('Set GH_TOKEN to read public GitHub funding links');
}

const projects: { key: string; project: NonNullable<Family['project']> }[] = [];
for (const key of await listFamilyKeys(registryData)) {
	const { project } = familySchema.parse(
		await readJson(join(registryData, 'families', key, 'family.json')),
	);
	if (project) {
		projects.push({ key, project });
	}
}

const report = await auditDonations(projects, token);
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) {
	await appendFile(process.env.GITHUB_STEP_SUMMARY, report);
}
