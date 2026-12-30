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
	],
	Statistics: [
		['listStats', 'Download Statistics'],
		['getFontStats', 'Font Download Statistics'],
		['getStatsBadge', 'Download Badge'],
	],
	Families: [
		['listFamilies', 'Font Families'],
		['getFamily', 'Font Family'],
		['getFamilySymbols', 'Family Symbols'],
	],
	Sources: [
		['getSource', 'Source Font'],
		['downloadSource', 'Download Source Font'],
		['getSourcePreview', 'Source Font Preview'],
		['getSourceCapabilities', 'Source Font Capabilities'],
	],
	Reference: [
		['getTaxonomy', 'Classifications and Tags'],
		['listLanguages', 'Languages'],
		['listSubsets', 'Unicode Subsets'],
		['getSubset', 'Unicode Subset'],
		['listAxes', 'Variable Axes'],
	],
	'Registry Builds': [
		['getRegistryRevision', 'Registry Revision'],
		['listRegistryFamilies', 'Snapshot Families'],
		['getRegistryFamily', 'Snapshot Family'],
		['getRegistrySubset', 'Snapshot Subset'],
	],
};
