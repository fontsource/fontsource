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
	manifest?: FontManifest;
	legacy?: Pick<GetFontResponse, 'subsets' | 'unicodeRange'>;
}
