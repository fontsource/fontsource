import { join, resolve } from 'node:path';

import { createFontContext } from '@fontsource-utils/core';
import { writePackage } from '@fontsource-utils/packager';
import { newOutputPath, stage } from '@fontsource-utils/packager/storage';
import { z } from 'zod';

import { RegistryIdParamSchema } from '../../../../api/shared/registry';
import { buildFamily } from '../../../../registry/scripts/build/family.ts';
import { loadBuildInputs } from '../../../../registry/scripts/build/inputs.ts';

export interface PackageBuildOptions {
	inputs: string;
	out: string;
	registryUrl?: string;
	revision?: string;
	text?: string;
	features?: string;
}

/** Build from one frozen registry snapshot, committing the output only on success. */
export async function buildPackages(
	ids: string[],
	options: PackageBuildOptions,
) {
	const families = z.array(RegistryIdParamSchema.shape.id).min(1).parse(ids);
	const featureSettings: Record<string, boolean> = {};
	for (const item of options.features?.split(',') ?? []) {
		if (!/^-?[A-Za-z0-9]{4}$/.test(item)) {
			throw new Error(`Invalid OpenType feature tag: ${item}`);
		}
		featureSettings[item.replace(/^-/, '')] = !item.startsWith('-');
	}
	if (options.text === '') {
		throw new Error('--text must not be empty');
	}
	const codepoints =
		options.text === undefined
			? undefined
			: [
					...new Set(
						Array.from(
							options.text,
							(character) => character.codePointAt(0) as number,
						),
					),
				];
	const output = await newOutputPath(options.out);
	const inputs = await loadBuildInputs(
		[...new Set(families)],
		resolve(options.inputs),
		options.registryUrl ?? 'https://api.fontsource.org',
		options.revision,
	);
	const { temporary, commit, cleanup } = await stage(
		output,
		'.fontsource-build-',
	);
	const context = createFontContext();
	try {
		for (const family of inputs.families) {
			for (const variable of [false, true]) {
				if (
					!(variable
						? family.distribution.variable
						: family.distribution.static)
				) {
					continue;
				}
				const result = await buildFamily(context, family, inputs, variable, {
					featureSettings,
					...(codepoints
						? { characters: [{ subset: 'custom', codepoints }] }
						: {}),
				});
				await writePackage(
					join(temporary, variable ? 'variable' : 'static', family.id),
					family,
					result,
					variable,
				);
			}
		}
		await commit();
	} finally {
		context.destroy();
		await cleanup();
	}
}
