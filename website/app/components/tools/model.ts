import type { FontFileFormat, FontInspection } from '@fontsource-utils/core';

import type { RegistrySource } from '@/utils/registry';

export const MAX_PROJECT_BYTES = 250 * 1024 ** 2;

interface FamilyExport {
	family: string;
	declaredVariant?: RegistrySource['declaredVariant'];
	license: string;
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

export interface CharacterSelection {
	mode: 'all' | 'subsets' | 'text';
	subsets: string[];
	text: string;
}

export interface FontOutputSettings {
	characters: CharacterSelection;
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
}

export const selectedFormats = (formats: FontOutputSettings['formats']) =>
	(['woff2', 'woff', 'ttf'] as const).filter((format) => formats[format]);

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
