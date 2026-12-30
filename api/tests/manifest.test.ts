import { expect, it } from 'vitest';

import { findAssetSource } from '../worker/src/features/cdn/assets.ts';
import {
	slantedMetadata,
	staticMetadata,
	variableAxes,
	variableMetadata,
} from './fixtures/metadata.ts';

function findLegacySource(
	metadata: typeof staticMetadata,
	file: string,
	axes?: typeof variableAxes,
) {
	const tag = {
		id: metadata.id,
		version: '5.0.0',
		requestedVersion: '5',
		isVariable: Boolean(axes),
	};
	return findAssetSource({ tag, metadata, axes }, file);
}

it('maps historical static downloads to their published web files', () => {
	for (const [extension, expected] of [
		['woff', 'woff'],
		['woff2', 'woff2'],
		['ttf', 'woff2'],
		['otf', 'woff2'],
	]) {
		expect(
			findLegacySource(staticMetadata, `latin-400-normal.${extension}`),
		).toBe(`latin-400-normal.${expected}`);
	}
	expect(
		findLegacySource(staticMetadata, 'latin-700-normal.woff2'),
	).toBeUndefined();
});

it('only accepts WOFF2 axis bundles for historical variable packages', () => {
	for (const file of ['latin-mono-normal.woff2', 'latin-full-normal.woff2']) {
		expect(findLegacySource(variableMetadata, file, variableAxes)).toBe(file);
	}
	for (const file of [
		'latin-400-normal.woff2',
		'latin-full-normal.woff',
		'latin-full-normal.ttf',
	]) {
		expect(
			findLegacySource(variableMetadata, file, variableAxes),
		).toBeUndefined();
	}
});

it('uses published variable filenames for slanted axis combinations', () => {
	for (const axis of ['mono', 'wght', 'slnt', 'standard', 'full']) {
		const file = `latin-${axis}-normal.woff2`;
		expect(
			findLegacySource(slantedMetadata, file, slantedMetadata.variable),
		).toBe(file);
	}
	expect(
		findLegacySource(
			slantedMetadata,
			'latin-slnt-oblique.woff2',
			slantedMetadata.variable,
		),
	).toBeUndefined();
});
