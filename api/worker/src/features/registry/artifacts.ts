import { artifactFile, matchesFile } from '@fontsource-utils/artifacts';
import { sha256 } from '@fontsource-utils/formats/content';
import {
	PreparedArtifactIdSchema,
	PreparedArtifactSchema,
	preparedArtifactPrefix,
} from '@fontsource-utils/formats/prepared-artifacts';
import { PreparedCatalogSchema } from '@fontsource-utils/formats/registry';
import type { Context } from 'hono';

import { CACHE_POLICIES } from '../../constants.ts';
import type { AppEnv } from '../../env.ts';
import { respondWithObject } from '../../utils/cache.ts';
import { badGateway, notFound } from '../../utils/errors.ts';
import { getCurrentSnapshot } from './snapshot.ts';

const readManifest = async (
	c: Context<AppEnv>,
	id: string,
	kind: string,
	artifact: string,
) => {
	const object = await c.env.FONTS.get(
		`${preparedArtifactPrefix(id, kind, artifact)}/manifest.json`,
	);
	if (!object) {
		throw notFound('Not Found. Completed font artifacts do not exist.');
	}
	const parsed = PreparedArtifactSchema.safeParse(
		await object.json().catch(() => null),
	);
	if (
		!parsed.success ||
		parsed.data.id !== id ||
		parsed.data.kind !== kind ||
		parsed.data.artifact !== artifact
	) {
		throw badGateway('Bad Gateway. Font artifact manifest is invalid.');
	}
	return { object, manifest: parsed.data };
};

// Cache only the immutable index, never the choice of live registry revision.
let prepared: { hash: string; pointers: Record<string, string> } | undefined;

async function currentArtifact(c: Context<AppEnv>, id: string) {
	const { revision, artifacts } = await getCurrentSnapshot(c.env.REGISTRY);
	if (artifacts === undefined) {
		// Pre-migration snapshots used one mutable pointer per family.
		const pointer = await c.env.FONTS.get(`prepared/${id}/current.json`);
		if (!pointer) {
			return;
		}
		const parsed = PreparedArtifactIdSchema.safeParse(
			await pointer.json().catch(() => null),
		);
		if (!parsed.success) {
			throw badGateway('Bad Gateway. Font artifact reference is invalid.');
		}
		return parsed.data;
	}
	if (prepared?.hash !== artifacts) {
		const index = await c.env.REGISTRY.get(
			`snapshots/${revision}/artifacts.json`,
		);
		if (!index || index.customMetadata?.sha256 !== artifacts) {
			throw badGateway('Bad Gateway. Prepared catalog is unavailable.');
		}
		const bytes = await index.text();
		if (sha256(bytes) !== artifacts) {
			throw badGateway('Bad Gateway. Invalid prepared catalog.');
		}
		try {
			const pointers = PreparedCatalogSchema.parse(JSON.parse(bytes));
			prepared = { hash: artifacts, pointers };
		} catch {
			throw badGateway('Bad Gateway. Invalid prepared catalog.');
		}
	}
	return Object.hasOwn(prepared.pointers, id)
		? prepared.pointers[id]
		: undefined;
}

export const getPreparedArtifact = async (
	c: Context<AppEnv>,
	id: string,
	kind: string,
	pinned?: string,
) => {
	const artifact = pinned ?? (await currentArtifact(c, id));
	if (!artifact) {
		throw notFound('Not Found. Completed font artifacts do not exist.');
	}
	const { object, manifest } = await readManifest(c, id, kind, artifact);
	const headers = new Headers(
		pinned ? CACHE_POLICIES.immutable : CACHE_POLICIES.metadata,
	);
	headers.set('Content-Type', 'application/json; charset=utf-8');
	headers.set('ETag', object.httpEtag);
	return new Response(JSON.stringify(manifest), { headers });
};

export const getPreparedArtifactFile = async (
	c: Context<AppEnv>,
	id: string,
	kind: string,
	artifact: string,
	path: string,
) => {
	// Files are not public until their complete manifest is present.
	const { manifest } = await readManifest(c, id, kind, artifact);
	const file = manifest.files.find((file) => file.path === path);
	if (!file) {
		throw notFound('Not Found. Font artifact file does not exist.');
	}
	const conditional = new Headers();
	const ifNoneMatch = c.req.header('If-None-Match');
	if (ifNoneMatch) {
		conditional.set('If-None-Match', ifNoneMatch);
	}
	const ref = artifactFile(preparedArtifactPrefix(id, kind, artifact), file);
	const object = await c.env.FONTS.get(ref.key, {
		onlyIf: conditional,
	});
	if (!object || !matchesFile(ref, object)) {
		throw badGateway('Bad Gateway. Font artifact file is missing or invalid.');
	}
	return respondWithObject(
		object,
		path.endsWith('.css') ? 'text/css; charset=utf-8' : 'font/woff2',
		CACHE_POLICIES.immutable,
	);
};
