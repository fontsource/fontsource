import { beforeEach, vi } from 'vitest';

type R2 = typeof import('../r2.ts');

// Capture publication output without compressing or uploading the whole registry.
export const putCurrentObject = vi.fn<R2['putCurrentObject']>();
export const putObject = vi.fn<R2['putObject']>();
export const putSourcePreview = vi.fn<R2['putSourcePreview']>();
export const readManifest = vi.fn<R2['readManifest']>();
export const readPreparedCatalog = vi.fn<R2['readPreparedCatalog']>();

beforeEach(() => {
	for (const operation of [
		putCurrentObject,
		putObject,
		putSourcePreview,
		readManifest,
		readPreparedCatalog,
	]) {
		operation.mockReset();
	}
});
