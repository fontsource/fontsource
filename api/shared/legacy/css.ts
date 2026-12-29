import {
	determineAxisKey,
	planCSSEntrypoints,
	resolveFontFaces,
} from '@fontsource-utils/core/css';
import type { VariableAxes } from '@fontsource-utils/formats/catalog';

import { getPublicFilename } from '../font-files.ts';
import { buildFontConfig, legacyVariableSubsets } from './font-config.ts';
import type { LegacyFontMetadata } from './metadata.ts';

// Resolve only the faces that the historical package actually shipped.
export const legacyCssFaces = (
	metadata: LegacyFontMetadata,
	filename: string,
	options: {
		axes?: VariableAxes;
		files: ReadonlySet<string>;
	},
) => {
	const config = buildFontConfig(metadata, options.axes);

	if (config.variable) {
		config.subsets = legacyVariableSubsets(config.subsets, options.files);
	}
	// In v5 a numeric slice can also be a weight (e.g. Noto Sans JP's 100.css).
	// Keep its original filename, but don't group it as a subset for weight imports.
	const weightImport =
		!config.variable &&
		(filename === 'index.css' ||
			config.weights.some(
				(weight) =>
					filename === `${weight}.css` || filename === `${weight}-italic.css`,
			));
	const faces = resolveFontFaces(config).flatMap((face) => {
		const sources = face.sources.filter((source) =>
			options.files.has(getPublicFilename(metadata.id, source.filename)),
		);
		if (!sources.some((source) => source.format === 'woff2')) {
			return [];
		}
		const sliceIndex =
			weightImport && /^\d+$/.test(face.subset)
				? Number(face.subset)
				: face.sliceIndex;
		return [{ ...face, sources, sliceIndex }];
	});
	if (!faces.length) {
		return;
	}
	// A legacy CDN subset URL includes both styles, unlike the v6 package import.
	if (!config.variable) {
		const subset = faces.filter(
			(face) => !face.sliceIndex && `${face.subset}.css` === filename,
		);
		if (subset.length) {
			return subset;
		}
	}
	// The legacy CDN root uses its primary axis, not the v6 weight-first default.
	const rootAxis =
		config.variable && filename === 'index.css'
			? determineAxisKey(config.variable)
			: undefined;
	const primary = rootAxis && faces.filter((face) => face.axisKey === rootAxis);
	const selected = primary?.length ? primary : faces;
	const entrypoints = planCSSEntrypoints(selected, config.variable);
	const indices = entrypoints[options.axes ? filename.toLowerCase() : filename];
	return indices?.map((index) => selected[index]);
};
