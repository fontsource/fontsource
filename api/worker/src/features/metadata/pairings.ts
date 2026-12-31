import { sha256 } from '@fontsource-utils/formats/content';
import {
	type FamilyPairings,
	FontPairingsSchema,
	type PairingIndex,
	type PairingQuery,
	projectPairings,
} from '@fontsource-utils/formats/pairings';
import { Sha256Schema } from '@fontsource-utils/formats/views';
import { HTTPException } from 'hono/http-exception';

import { badGateway, notFound } from '../../utils/errors.ts';
import { readPublication } from './store.ts';

let cached: { hash: string; index: PairingIndex } | undefined;
async function view<T>(env: Env, hash: string): Promise<T> {
	if (!Sha256Schema.safeParse(hash).success) {
		throw badGateway('Bad Gateway. Invalid pairing snapshot.');
	}
	const body = await (await env.REGISTRY.get(`views/sha256/${hash}`))?.text();
	if (!body || sha256(body) !== hash) {
		throw badGateway('Bad Gateway. Invalid pairing snapshot.');
	}
	// biome-ignore lint/plugin/no-unchecked-json: the digest pins this internal catalog snapshot; FontPairingsSchema validates the projected response.
	const snapshot: T = JSON.parse(body);
	return snapshot;
}

export async function getPairings(env: Env, id: string, query: PairingQuery) {
	const { pairings, packages } = await readPublication(env);
	const missing = 'No published pairings for this family.';
	if (pairings === undefined || !Object.hasOwn(packages, id)) {
		throw notFound(missing);
	}
	// Only cache the shared view, keyed by its immutable digest, never the KV selection.
	try {
		if (cached?.hash !== pairings) {
			const index = await view<PairingIndex>(env, pairings);
			if (!index.families || !index.samples || !index.companions) {
				throw new Error('Invalid index');
			}
			cached = { hash: pairings, index };
		}
		const { index } = cached;
		if (!Object.hasOwn(index.families, id)) {
			throw notFound(missing);
		}
		const record = await view<FamilyPairings>(env, index.families[id]);
		if (record.family.id !== id) {
			throw new Error('Unexpected family');
		}
		const result = FontPairingsSchema.parse(
			projectPairings(index, record, query),
		);
		for (const role of [result.heading, result.body]) {
			if (!role?.anchor) {
				continue;
			}
			for (const face of [role.anchor, ...role.companions]) {
				if (
					packages[face.id]?.[face.variable ? 'variable' : 'static'] !==
					face.version
				) {
					throw new Error('Unexpected version');
				}
			}
		}
		return result;
	} catch (error) {
		if (error instanceof HTTPException && error.status === 404) {
			throw error;
		}
		throw badGateway('Bad Gateway. Invalid pairing snapshot.');
	}
}
