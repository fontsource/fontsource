import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { parseJson } from '@fontsource-utils/formats/json';
import { packageName } from '@fontsource-utils/formats/package-name';
import {
	PreparedArtifactSchema,
	preparedArtifactPrefix,
	preparedArtifactUrl,
} from '@fontsource-utils/formats/prepared-artifacts';
import { artifactIdentity } from '@fontsource-utils/registry/artifacts';
import { frozenSnapshot } from '@fontsource-utils/registry/inputs';
import { preparedMetadata } from '@fontsource-utils/registry/prepared-output';
import { webPlan } from '@fontsource-utils/registry/web-plans';

import { digest, read } from '../src/cache.ts';
import type { Plan, Prepared } from '../src/catalog.ts';
import { buildKey, referenceSource } from '../src/compile.ts';
import { measure } from '../src/metrics.ts';
import { select } from '../src/selection.ts';

// Only the package builder sees these trusted, local registry outputs. Never
// discover an unpinned "latest" manifest on a developer's machine.
export async function prepare(
	plan: Plan,
	processor: string,
	inputs: string,
	out: string,
): Promise<Prepared | undefined> {
	const { id } = plan;
	const frozen = await read(join(inputs, id, 'snapshot.json'));
	if (!frozen) {
		return;
	}
	const snapshot = frozenSnapshot(id, parseJson(frozen.toString()));
	const { family } = snapshot;
	const kind = plan.targets[0].type;
	if (!family.distribution[kind]) {
		return;
	}
	const expected = webPlan(family, snapshot.subsets, kind);
	const { features: _, classifications: __, license: ___, ...current } = plan;
	if (!isDeepStrictEqual(current, expected)) {
		return;
	}
	const artifact = artifactIdentity(processor, snapshot);
	const path = join(
		out,
		preparedArtifactPrefix(id, kind, artifact),
		'manifest.json',
	);
	const bytes = await read(path);
	if (!bytes) {
		return;
	}
	const data = PreparedArtifactSchema.parse(JSON.parse(bytes.toString()));
	if (
		data.artifact !== artifact ||
		data.kind !== kind ||
		!isDeepStrictEqual(data.metadata, preparedMetadata(family))
	) {
		throw new Error(`Mismatched prepared manifest: ${path}`);
	}

	// Pin the full default once. At build time the consumer may omit complete
	// faces, but it must never change how a pinned file would be compiled.
	const selection = select(plan, { features: new Set(), axes: new Set() }, {});
	const slices = new Set(
		plan.characters.filter((c) => c.sliceIndex).map((c) => c.subset),
	);
	const faces: Prepared['faces'] = [];
	for (const target of selection.targets) {
		if (target.type === 'variable') {
			const bundle = plan.targets.find(
				(t) =>
					t.type === 'variable' &&
					t.style === target.style &&
					t.axisKey === 'wght',
			);
			if (
				!target.axes.wght ||
				Object.keys(target.axes).length !== 1 ||
				bundle?.source !== target.source
			) {
				return;
			}
		}
		const matches = data.manifest.faces.filter(
			(f) =>
				(f.variantStyle ?? f.style) === target.style &&
				(target.type === 'variable'
					? f.axisKey === 'wght'
					: f.weight === target.weight) &&
				(f.sliceIndex || !slices.has(f.subset)),
		);
		if (!matches.length) {
			return;
		}
		faces.push(...matches);
	}
	const source = referenceSource(selection);
	const original = join(inputs, id, 'sources', source);
	const raw = await read(original);
	if (!raw || digest(raw) !== source) {
		throw new Error(`${id}: missing or corrupt reference source`);
	}
	const metrics = await measure(original);
	if (!metrics) {
		return;
	}
	const files = new Map(data.files.map((f) => [f.path, f.sha256]));
	const hashes: Record<string, string> = {};
	for (const face of faces) {
		for (const { filename } of face.sources) {
			const hash = files.get(`files/${filename}`);
			if (!hash) {
				throw new Error(`${id}: missing prepared file ${filename}`);
			}
			hashes[filename] = hash;
		}
	}
	return {
		key: buildKey(selection),
		packageName: packageName(id, kind),
		base: preparedArtifactUrl(id, kind, artifact),
		faces,
		hashes,
		metrics,
	};
}
