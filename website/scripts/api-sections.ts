// Group related operations across OpenAPI tags without changing Swagger.
export const sections: Record<string, [id: string, label?: string][]> = {
	Fonts: [
		['listFonts', 'Fonts'],
		['getFont', 'Font by ID'],
		['listFontValues', 'Font Attributes'],
	],
	'Variable Fonts': [
		['listVariableFonts', 'Variable Fonts'],
		['getVariableFont', 'Variable Font Axes'],
		['listAxisRegistry', 'Axis Registry'],
	],
	Packages: [
		['listPublishedPackages', 'Published Packages'],
		['getPackageOutput', 'Package Manifest'],
		['getFontVersions', 'Package Versions'],
		['resolveFontPackages'],
	],
	'Files and Downloads': [
		['getCssFile', 'CSS Stylesheet'],
		['getBinaryAsset', 'Font File'],
		['downloadFont'],
		['getFontOpenGraphImage', 'Open Graph Image'],
	],
	Statistics: [
		['listStats', 'Download Statistics'],
		['getFontStats', 'Font Download Statistics'],
		['getStatsBadge', 'Download Badge'],
	],
	'Registry Families': [
		['listRegistryFamilies', 'Font Families'],
		['getRegistryFamily', 'Font Family'],
		['getRegistryFamilySymbols', 'Family Symbols'],
		['getRegistryTaxonomy', 'Classifications and Tags'],
		['getRegistryRevision', 'Registry Revision'],
	],
	'Languages and Axes': [
		['listRegistryLanguages', 'Languages'],
		['listRegistrySubsets', 'Unicode Subsets'],
		['getRegistrySubset', 'Unicode Subset'],
		['listRegistryAxes', 'Variable Axes'],
	],
	'Source Fonts': [
		['getRegistrySource', 'Source Font'],
		['getRegistrySourcePreview', 'Source Font Preview'],
		['getRegistrySourceCapabilities', 'Source Font Capabilities'],
	],
	'Web Assets': [
		['getPreparedArtifact', 'Web Assets'],
		['getPreparedArtifactFile', 'Web Stylesheet'],
		['getPreparedArtifactFont', 'Web Font'],
	],
};
