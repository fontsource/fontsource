import { lstat, readdir, readFile } from 'node:fs/promises';
import { basename, join, relative, resolve } from 'node:path';

import { withFontContext } from '@fontsource-utils/core';
import { inspectFont, summarizeFont } from '@fontsource-utils/core/inspection';
import { assertPackageLicense } from '@fontsource-utils/packager';
import {
	inspectSources,
	parseSubmission,
	submissionVariants,
} from '@fontsource-utils/registry/submissions';

export async function inspect(path: string) {
	return withFontContext(async (ctx) => {
		const font = await inspectFont(ctx, new Uint8Array(await readFile(path)));
		return {
			family: font.familyName,
			subfamily: font.subfamilyName,
			variable: font.axes.length > 0,
			...summarizeFont(font),
		};
	});
}

export async function verify(directory: string) {
	const root = resolve(directory);
	const id = basename(root);
	const document = async (name: string) => {
		const path = join(root, name);
		if (!(await lstat(path)).isFile()) {
			throw new Error(`Expected regular file: ${path}`);
		}
		return readFile(path, 'utf8');
	};
	const metadata = parseSubmission(
		id,
		JSON.parse(await document('metadata.json')),
	);
	assertPackageLicense(
		{ id, provider: 'fontsource' },
		metadata.license.id,
		await document('license.txt'),
	);
	const files = join(root, 'files');
	if (!(await lstat(files)).isDirectory()) {
		throw new Error(`Expected directory: ${files}`);
	}
	const paths: string[] = [];
	for (const entry of await readdir(files, {
		recursive: true,
		withFileTypes: true,
	})) {
		if (entry.isDirectory()) {
			continue;
		}
		const path = relative(root, join(entry.parentPath, entry.name)).replaceAll(
			'\\',
			'/',
		);
		if (!entry.isFile()) {
			throw new Error(`Expected regular font file: ${path}`);
		}
		paths.push(path);
	}
	return withFontContext(async (ctx) => {
		const inspected = await inspectSources(ctx, metadata, paths, (path) =>
			readFile(join(root, path)),
		);
		const variants = submissionVariants(metadata, inspected);
		return {
			id,
			originals: inspected.sources.length,
			static:
				variants.static?.map(({ weight, style }) => `${weight} ${style}`) ?? [],
			variable:
				variants.variable?.map(({ axisKey, style }) => `${axisKey} ${style}`) ??
				[],
		};
	});
}
