import type { FontFileFormat } from '@fontsource-utils/core';
import type { FontInspection } from '@fontsource-utils/core/inspection';

import type { FamilyPreview } from '@/utils/preview-handoff';
import type { RegistrySource } from '@/utils/registry';

export const MAX_PROJECT_BYTES = 250 * 1024 ** 2;

export interface CatalogFont {
	id: string;
	family: string;
	license: string;
	source: Pick<RegistrySource, 'sha256' | 'filename' | 'declaredVariant'>;
}
export type CatalogRequest = CatalogFont | { problem: string } | null;

interface FamilyExport {
	family: string;
	declaredVariant?: RegistrySource['declaredVariant'];
	license: string;
	preview?: FamilyPreview;
	styleCSS?: string;
}

export type FontToolPreset = 'converter' | 'optimizer';

export interface FontSourceEntry {
	id: number;
	file: File;
	registry?: FamilyExport;
	inspection: FontInspection | null;
	error?: string;
}

export const buildDuplicateFilenameLabels = (
	sources: FontSourceEntry[],
): ReadonlyMap<number, string> => {
	const groups = new Map<string, FontSourceEntry[]>();
	for (const source of sources) {
		const filename = source.file.name.normalize('NFC').toLowerCase();
		const group = groups.get(filename) ?? [];
		group.push(source);
		groups.set(filename, group);
	}

	const labels = new Map<number, string>();
	for (const group of groups.values()) {
		if (group.length < 2) {
			continue;
		}
		for (const [index, source] of group.entries()) {
			labels.set(source.id, `, duplicate ${index + 1} of ${group.length}`);
		}
	}
	return labels;
};

export interface CharacterSelection {
	customText?: string;
	linked?: boolean;
	mode: 'all' | 'subsets' | 'text';
	subsets: string[];
	text: string;
}

export interface FontOutputSettings {
	characters: CharacterSelection;
	features?: string[];
	fixedWeight?: number;
	formats: { woff2: boolean; woff: boolean; ttf: boolean };
	includeCss: boolean;
	display: string;
	path: string;
}

export function characterSelectionError(selection: CharacterSelection) {
	if (selection.mode === 'text' && !selection.text.trim()) {
		return 'Enter the text you want to keep.';
	}
	if (selection.mode === 'subsets' && !selection.subsets.length) {
		return 'Choose at least one character set.';
	}
	return undefined;
}

export const selectedFormats = (formats: FontOutputSettings['formats']) =>
	(['woff2', 'woff', 'ttf'] as const).filter((format) => formats[format]);

export interface ToolPreview {
	id?: number;
	text?: string;
	size?: number;
	axes?: Record<string, number>;
	features?: Record<string, boolean>;
}

type ArtifactFormat = FontFileFormat | 'css' | 'license';

export interface FontArtifact {
	filename: string;
	format: ArtifactFormat;
	data: Uint8Array;
	/** Retained only for the single webfont comparison. */
	inspection?: FontInspection;
	sourceId?: number;
	familyId?: string;
}

export type InspectedSource = FontSourceEntry & { inspection: FontInspection };

// The editor and a linked export must agree even after removing the selected file.
export function resolvePreview(
	sources: InspectedSource[],
	preview: ToolPreview,
	settings: FontOutputSettings,
) {
	const current =
		sources.find((source) => source.id === preview.id) ?? sources[0];
	const defaultText = current?.registry?.preview?.text ?? 'Daydream';
	const previewText = preview.text ?? defaultText;
	const { characters } = settings;
	const output =
		sources.length === 1 && characters.linked
			? { ...settings, characters: { ...characters, text: previewText } }
			: settings;
	return { current, defaultText, previewText, output };
}

export function originalStyleCSS(
	source: InspectedSource | undefined,
	output: FontOutputSettings,
) {
	const registry = source?.registry;
	if (!registry?.styleCSS || output.fixedWeight !== undefined) {
		return;
	}
	// Don't advertise a specimen that depends on a deselected feature.
	const missingFeature = Object.entries(registry.preview?.features ?? {}).some(
		([tag, on]) => on && !output.features?.includes(tag),
	);
	return missingFeature ? undefined : registry.styleCSS;
}

export interface FontFamilyGroup {
	id: string;
	name: string;
	sources: InspectedSource[];
}

export function groupFamilies(sources: InspectedSource[]): FontFamilyGroup[] {
	const groups = new Map<string, InspectedSource[]>();
	for (const source of sources) {
		const name = source.registry?.family ?? source.inspection.familyName;
		const entries = groups.get(name);
		if (entries) {
			entries.push(source);
		} else {
			groups.set(name, [source]);
		}
	}
	const used = new Set<string>();
	return [...groups]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([name, sources]) => {
			const slug =
				name
					.toLowerCase()
					.normalize('NFKD')
					.replace(/[^a-z0-9]+/g, '-')
					.replace(/(^-|-$)/g, '') || 'font';
			let id = slug;
			for (let suffix = 2; used.has(id); suffix++) {
				id = `${slug}-${suffix}`;
			}
			used.add(id);
			return { id, name, sources };
		});
}

export const defaultOutput = (preset: FontToolPreset): FontOutputSettings => ({
	characters: { mode: 'all', subsets: [], text: '' },
	formats: { woff2: true, woff: false, ttf: false },
	includeCss: preset === 'optimizer',
	display: 'swap',
	path: './files',
});
