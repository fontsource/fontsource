import type {
	GetFontResponse,
	GetPackageOutputResponse,
	GetVariableFontResponse,
} from '@fontsource-utils/api';
import type { FontFace, FontStyle } from '@fontsource-utils/core/css';

// Shared presentation fields keep page components independent of package generation.
export type FontPageMetadata = Pick<
	GetFontResponse,
	| 'id'
	| 'family'
	| 'category'
	| 'weights'
	| 'defSubset'
	| 'variable'
	| 'version'
	| 'source'
	| 'lastModified'
> & { styles: FontStyle[]; weightRange?: string };

export type FontManifest = Omit<
	GetPackageOutputResponse['manifest'],
	'faces'
> & {
	faces: FontFace[];
};

export interface FontPackage {
	version: string;
	metadata: FontPageMetadata;
	variable?: GetVariableFontResponse;
	manifest: FontManifest;
}

export const installationStylesheet = (
	key: string | number,
	style: FontStyle,
) => `${key}${style === 'normal' ? '' : '-italic'}.css`;

// Get Font offers weight and axis stylesheets, not individual subset
// imports. A named import can contain an entire CJK range alongside its slices.
export function installationManifest(manifest: FontManifest): FontManifest {
	const names = new Set(['index.css']);
	for (const { isVariable, axisKey, weight } of manifest.faces) {
		const key = isVariable ? axisKey?.toLowerCase() : weight;
		if (key !== undefined) {
			names.add(installationStylesheet(key, 'normal'));
			names.add(installationStylesheet(key, 'italic'));
		}
	}
	const entries = Object.entries(manifest.entrypoints).filter(([name]) =>
		names.has(name.toLowerCase()),
	);
	const used = new Set(entries.flatMap(([, indices]) => indices));
	if (used.size === manifest.faces.length) {
		return { ...manifest, entrypoints: Object.fromEntries(entries) };
	}

	// Installation choices follow first appearance, even for older packages
	// with a variant available only through a named import.
	const variants = new Map<string, number[]>();
	for (const [index, face] of manifest.faces.entries()) {
		const key = JSON.stringify([face.axisKey, face.weight, face.style]);
		const indices = variants.get(key) ?? [];
		indices.push(index);
		variants.set(key, indices);
	}
	const faces: FontManifest['faces'] = [];
	const positions: number[] = [];
	for (const indices of variants.values()) {
		const selected = indices.filter((index) => used.has(index));
		for (const index of selected.length ? selected : [indices[0]]) {
			positions[index] = faces.length;
			faces.push(manifest.faces[index]);
		}
	}
	const entrypoints = Object.fromEntries(
		entries.map(([name, indices]) => [
			name,
			indices.map((index) => positions[index]),
		]),
	);
	return { ...manifest, faces, entrypoints };
}
