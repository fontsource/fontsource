import { UnicodeSet } from '@ayuhito/unicode-set';
import {
	buildFont,
	convertFont,
	createFontContext,
	type FontBuildConfig,
	type FontBuildTarget,
	inspectFont,
	planConversionFormats,
	UnsupportedCffToTtfError,
} from '@fontsource-utils/core';
import { generateCSS, type UrlResolver } from '@fontsource-utils/core/css';

import { processWithConcurrency } from '@/utils/processWithConcurrency';
import { formatCodepoint } from '@/utils/registry';
import { createZip } from '@/utils/zip';
import { resolveConversionArtifacts } from './artifacts';
import {
	type FontArtifact,
	type FontFamilyGroup,
	type FontOutputSettings,
	type FontSourceEntry,
	type InspectedSource,
	originalStyleCSS,
	selectedFormats,
} from './model';
import { webfontUrl } from './utils';

interface Job {
	onProgress: (progress: { value: number; text: string }) => void;
	shouldStop: () => boolean;
}

export async function inspectFiles(
	entries: FontSourceEntry[],
	onRead: (source: FontSourceEntry) => void,
	shouldStop: Job['shouldStop'],
) {
	const ctx = createFontContext();
	try {
		await processWithConcurrency(
			entries,
			async (entry) => {
				try {
					const inspection = await inspectFont(
						ctx,
						new Uint8Array(await entry.file.arrayBuffer()),
					);
					onRead({ ...entry, inspection });
				} catch {
					onRead({
						...entry,
						error: 'We couldn’t read this font. Try another copy.',
					});
				}
			},
			shouldStop,
		);
	} finally {
		ctx.destroy();
	}
}

function licenseFile(license: string, familyId?: string): FontArtifact {
	return {
		filename: familyId ? `${familyId}/LICENSE.txt` : 'LICENSE.txt',
		format: 'license',
		familyId,
		data: new TextEncoder().encode(license),
	};
}

export async function runConversion(
	readySources: InspectedSource[],
	output: FontOutputSettings,
	{ onProgress, shouldStop }: Job,
) {
	const errors: Record<string, string> = {};
	const requestedFormats = selectedFormats(output.formats);
	const ctx = createFontContext();
	let completed = 0;

	try {
		const processed = await processWithConcurrency(
			readySources,
			async (source) => {
				try {
					const { formats, skippedTtf } = planConversionFormats(
						source.inspection,
						requestedFormats,
					);
					if (formats.length === 0) {
						throw new UnsupportedCffToTtfError();
					}
					const converted = await convertFont(
						ctx,
						new Uint8Array(await source.file.arrayBuffer()),
						formats,
						source.file.name,
					);
					for (const file of converted) {
						await inspectFont(ctx, file.data);
					}
					return { source, converted, skippedTtf };
				} catch (error) {
					errors[source.id] =
						error instanceof UnsupportedCffToTtfError
							? error.message
							: 'We could not convert this font. Try another copy.';
					return { source, converted: [], skippedTtf: false };
				} finally {
					completed++;
					onProgress({
						value: (completed / readySources.length) * 100,
						text: `${completed} of ${readySources.length} ${readySources.length === 1 ? 'font' : 'fonts'} processed`,
					});
				}
			},
			shouldStop,
		);

		const resolved = resolveConversionArtifacts(
			processed.results.map(({ source, converted }) => ({
				sourceId: source.id,
				results: converted,
			})),
		);
		const skippedTtfCount = processed.results.filter(
			({ skippedTtf }) => skippedTtf,
		).length;
		const notices: string[] = [];
		if (skippedTtfCount > 0) {
			notices.push(
				`TTF could not be created for ${skippedTtfCount} ${skippedTtfCount === 1 ? 'font' : 'fonts'}. Other selected formats are ready below.`,
			);
		}
		if (resolved.renamedArtifactCount > 0) {
			notices.push(
				`Renamed ${resolved.renamedArtifactCount} output ${resolved.renamedArtifactCount === 1 ? 'file' : 'files'} to avoid duplicate ${resolved.renamedArtifactCount === 1 ? 'filename' : 'filenames'}.`,
			);
		}
		const artifacts: FontArtifact[] = resolved.artifacts;
		// Only one catalog source can be opened in a session. Don't include
		// its license when only other (local) files converted successfully.
		const licensed = processed.results.find(
			({ source, converted }) => source.registry && converted.length,
		)?.source.registry;
		if (licensed) {
			artifacts.push(licenseFile(licensed.license));
		}
		return {
			artifacts,
			errors,
			notices,
			processedCount: processed.processedCount,
			totalCount: readySources.length,
			stopped: processed.stopped,
		};
	} finally {
		ctx.destroy();
	}
}

async function buildTarget(
	{ file, inspection, registry }: InspectedSource,
	fixedWeight?: number,
): Promise<FontBuildTarget> {
	const source = new Uint8Array(await file.arrayBuffer());
	const variant = registry?.declaredVariant;
	const italic = registry?.preview?.axes.ital;
	const sourceStyle =
		inspection.style === 'oblique' ? 'italic' : inspection.style;
	const style =
		variant?.style ??
		(italic === undefined ? sourceStyle : italic ? 'italic' : 'normal');
	if (fixedWeight === undefined && inspection.axes.length) {
		return {
			type: 'variable',
			source,
			style,
			axisKey: 'full',
			axes: Object.fromEntries(inspection.axes.map((axis) => [axis.tag, axis])),
		};
	}
	const { weight } = inspection;
	return {
		type: 'static',
		source,
		style,
		weight:
			fixedWeight ??
			variant?.weight ??
			(typeof weight === 'number' ? weight : weight.default),
	};
}

function* visibleCharacters(points: UnicodeSet) {
	for (const point of points) {
		if (!/[\p{Cc}\p{Cf}\p{Z}]/u.test(String.fromCodePoint(point))) {
			yield point;
		}
	}
}

function coverageNotice(file: File, missing: UnicodeSet, exact: boolean) {
	const count = missing.size;
	if (!count) {
		return;
	}
	const examples: string[] = [];
	if (exact) {
		for (const point of missing) {
			examples.push(formatCodepoint(point));
			if (examples.length === 8) {
				break;
			}
		}
	}
	const sample = exact
		? ` (${examples.join(', ')}${count > 8 ? ', …' : ''})`
		: '';
	return `${file.name} doesn’t support ${count} ${count === 1 ? 'character' : 'characters'} in your selection${sample}. A fallback font may be used instead.`;
}

export async function runPackageBuild(
	families: FontFamilyGroup[],
	output: FontOutputSettings,
	{ onProgress, shouldStop }: Job,
) {
	const single =
		families.length === 1 && families[0].sources.length === 1
			? families[0].sources[0]
			: undefined;
	const fixedWeight = single?.inspection.axes.some(
		(axis) => axis.tag === 'wght',
	)
		? output.fixedWeight
		: undefined;
	const { resolveCharacters } = await import('./characters');
	const formats = (['woff2', 'woff'] as const).filter(
		(format) => output.formats[format],
	);
	const codepoints = await resolveCharacters(output.characters);
	// Spacing and control characters still go into a valid subset, but a
	// space shared with an unsupported script isn't a usable export.
	const visible =
		codepoints === 'all'
			? undefined
			: new UnicodeSet(visibleCharacters(codepoints));
	const exact = output.characters.mode === 'text';
	const resolver: UrlResolver = ({ source }) =>
		webfontUrl(output.path, source.filename);
	const cssOptions = { display: output.display, resolver };
	const featureSettings =
		single && output.features?.length
			? Object.fromEntries(output.features.map((tag) => [tag, true]))
			: undefined;
	const notices: string[] = [];
	const ctx = createFontContext();
	const errors: Record<string, string> = {};
	const familyProgress = Array<number>(families.length).fill(0);
	let totalProgress = 0;

	try {
		const processed = await processWithConcurrency(
			families,
			async (family, index) => {
				const updateFamilyProgress = (value: number) => {
					totalProgress += value - (familyProgress[index] ?? 0);
					familyProgress[index] = value;
					onProgress({
						value: (totalProgress / families.length) * 100,
						text:
							families.length === 1
								? `Optimizing ${family.name}…`
								: `Optimizing ${families.length} font families…`,
					});
				};
				const familyArtifacts: FontArtifact[] = [];

				try {
					if (visible && codepoints !== 'all') {
						const familyNotices: string[] = [];
						for (const source of family.sources) {
							const covered = new UnicodeSet(source.inspection.unicodeRanges);
							if (visible.isDisjointFrom(covered)) {
								errors[family.id] =
									`${source.file.name} doesn’t support any visible characters in your selection. Choose another character set or enter different text.`;
								return [];
							}
							const notice = coverageNotice(
								source.file,
								(exact ? codepoints : visible).difference(covered),
								exact,
							);
							if (notice) {
								familyNotices.push(notice);
							}
						}
						notices.push(...familyNotices);
					}

					const targets: FontBuildTarget[] = [];
					for (const source of family.sources) {
						targets.push(await buildTarget(source, fixedWeight));
					}
					const config: FontBuildConfig = {
						id: family.id,
						family: family.name,
						characters:
							codepoints === 'all' ? 'all' : [{ subset: 'custom', codepoints }],
						formats,
						featureSettings,
						targets,
					};
					const result = await buildFont(ctx, config, {
						onProgress: updateFamilyProgress,
					});

					for (const font of result.fonts) {
						const inspected = await inspectFont(ctx, font.content);
						familyArtifacts.push({
							inspection:
								single && font.format === 'woff2' ? inspected : undefined,
							filename: `${family.id}/${font.filename}`,
							format: font.format,
							data: font.content,
							familyId: family.id,
						});
					}

					const registry = family.sources.find((s) => s.registry)?.registry;
					if (registry) {
						familyArtifacts.push(licenseFile(registry.license, family.id));
					}
					if (output.includeCss) {
						// A package's index.css can be a single default face. A custom ZIP needs every selected face.
						const style = originalStyleCSS(single, output);
						// A retained ital axis can render either style; match the requested
						// variant instead of advertising only the file's default style.
						const faces = result.faces.map((face) =>
							face.variantStyle &&
							face.axes?.some((axis) => axis.tag === 'ital')
								? { ...face, style: face.variantStyle }
								: face,
						);
						const css =
							generateCSS(family.name, faces, cssOptions) +
							(style ? `\n${style}\n` : '');
						if (css) {
							familyArtifacts.push({
								filename: `${family.id}/index.css`,
								format: 'css',
								data: new TextEncoder().encode(css),
								familyId: family.id,
							});
						}
					}
				} catch (error) {
					errors[family.id] =
						error instanceof Error &&
						error.message.startsWith('Multiple distinct fonts would be written')
							? 'This family has more than one file for the same weight and style. Remove the duplicate and try again.'
							: 'We could not optimize this family. Try another copy of its font files.';
					return [];
				} finally {
					updateFamilyProgress(1);
				}

				return familyArtifacts;
			},
			shouldStop,
		);
		return {
			artifacts: processed.results.flat(),
			errors,
			notices,
			processedCount: processed.processedCount,
			totalCount: families.length,
			stopped: processed.stopped,
		};
	} finally {
		ctx.destroy();
	}
}

export function createToolArchive(artifacts: FontArtifact[]) {
	const zip = createZip();
	for (const artifact of artifacts) {
		zip.add(artifact.filename, artifact.data);
	}
	return zip.finish();
}
