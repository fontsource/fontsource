import type { GetTaxonomyResponse } from '@fontsource-utils/api';

import {
	categoryDiscoveryContent,
	tagDiscoveryContent,
	variableDiscoveryContent,
} from './discovery-content';
import {
	type DiscoveryCoverage,
	type DiscoveryNames,
	discoveryLanguages,
} from './discovery-languages';
import { subsetToLanguage } from './language/subsets';
import { languageAliases } from './search';

const MIN_DISCOVERY_FAMILIES = 10;

interface DiscoveryRouteState {
	category?: string;
	classifications?: string;
	tags?: string;
	languages?: string;
	subsets?: string;
	variable?: boolean;
}

export interface DiscoveryPage {
	count: number;
	description: string;
	heading: string;
	intro: string;
	kind: 'category' | 'tag' | 'language' | 'variable';
	label: string;
	path: string;
	routeState: DiscoveryRouteState;
	alternative?: { path: string; label: string };
}

// Local, preview and pre-migration catalogs have no indexed counts.
export function previewLanguageCounts(
	coverage: DiscoveryCoverage,
	catalogFamilies: { id: string }[],
) {
	const listed = new Set(catalogFamilies.map(({ id }) => id));
	const included = coverage.families.map((id) => Number(listed.has(id)));
	const languages: Record<string, number> = {};
	for (const { languages: ids, members } of coverage.groups) {
		const count = members.reduce((sum, index) => sum + included[index], 0);
		for (const id of ids) {
			languages[id] = count;
		}
	}
	return languages;
}

interface DiscoveryCounts {
	categories: Record<string, number>;
	classifications: Record<string, number>;
	tags: Record<string, number>;
	languages: Record<string, number>;
	subsets: Record<string, number>;
	variable: number;
}

export interface DirectoryEntry
	extends Pick<DiscoveryPage, 'path' | 'label' | 'count' | 'kind'> {
	tag?: string;
	languageId?: string;
	terms: string[];
	script?: string;
}

// Only indexed pages appear in the directory. A typed search can also open
// a smaller language selection directly in the catalog, which is noindex.
export function directoryEntries(
	pages: DiscoveryPage[],
	taxonomy: GetTaxonomyResponse,
	languageNames: DiscoveryNames,
	counts: Record<string, number>,
) {
	const byLanguage = new Map<string, DirectoryEntry>();
	const entries = pages.map(({ path, label, count, kind, routeState }) => {
		const { tags: tag, languages: id, subsets } = routeState;
		const terms: string[] = [];
		if (tag) {
			terms.push(taxonomy.tagGroups[tag.split('/')[0]].label);
			const style = tagDiscoveryContent[tag];
			if (style) {
				terms.push(style.specimen, ...style.aliases);
			}
		}
		if (subsets) {
			terms.push(...(discoveryLanguages[subsets]?.aliases ?? []));
		}
		const entry = { path, label, count, kind, tag, languageId: id, terms };
		if (id) {
			byLanguage.set(id, entry);
		}
		return entry;
	});
	const filters: DirectoryEntry[] = [];
	for (const [id, count] of Object.entries(counts)) {
		const page = byLanguage.get(id);
		const { names = [], script } = languageNames[id] ?? {};
		const label = page?.label ?? names[0];
		if (!count || !label) {
			continue;
		}
		const terms = new Set([...names, ...(languageAliases[id] ?? [])]);
		terms.delete(label);
		if (page) {
			page.terms = [...terms];
			page.script = script;
		} else {
			filters.push({
				path: `/?languages=${id}`,
				languageId: id,
				label,
				count,
				kind: 'language',
				terms: [...terms],
				script,
			});
		}
	}
	return { entries, filters };
}

export function getLanguagePages(
	counts: Pick<DiscoveryCounts, 'languages' | 'subsets'>,
): DiscoveryPage[] {
	const pages: DiscoveryPage[] = Object.entries(discoveryLanguages)
		.map(([slug, content]) => {
			const { id, intro } = content;
			const label = content.label ?? subsetToLanguage(slug);
			return {
				count: (id ? counts.languages[id] : counts.subsets[slug]) ?? 0,
				description:
					content.description ?? `Browse open-source ${label} fonts. ${intro}`,
				heading: `${label} Fonts`,
				intro,
				kind: 'language' as const,
				label,
				path: `/languages/${slug}`,
				routeState: id ? { languages: id } : { subsets: slug },
			};
		})
		.filter((page) => page.count >= MIN_DISCOVERY_FAMILIES);

	// The picker combines languages with AND. Link the two choices instead.
	const simplified = pages.find(
		(page) => page.routeState.languages === 'zh_Hans',
	);
	const traditional = pages.find(
		(page) => page.routeState.languages === 'zh_Hant',
	);
	if (simplified && traditional) {
		simplified.alternative = {
			path: traditional.path,
			label: 'Traditional Chinese fonts',
		};
		traditional.alternative = {
			path: simplified.path,
			label: 'Simplified Chinese fonts',
		};
	}
	return pages;
}

export const getDiscoveryPages = (
	counts: DiscoveryCounts,
	taxonomy: GetTaxonomyResponse,
): DiscoveryPage[] => {
	const tags = Object.entries(taxonomy.tags);
	const pages: DiscoveryPage[] = [
		...getLanguagePages(counts),
		...Object.entries(taxonomy.classifications).map(([id, { label }]) => {
			const content = categoryDiscoveryContent[id];
			return {
				count: counts.classifications[id] ?? 0,
				description:
					content?.description ??
					`Browse open-source ${label.toLowerCase()} fonts. Preview, compare, and self-host font families with Fontsource.`,
				heading: `${label} Fonts`,
				intro:
					content?.intro ??
					`Explore ${label.toLowerCase()} typefaces and preview your own text before choosing a family to self-host.`,
				kind: 'category' as const,
				label,
				path: `/categories/${id}`,
				routeState: { classifications: id },
			};
		}),
		// Icons is a shipped legacy category, not an alias for all symbol fonts.
		{
			count: counts.categories.icons ?? 0,
			...categoryDiscoveryContent.icons,
			heading: 'Icon Fonts',
			kind: 'category',
			path: '/categories/icons',
			routeState: { category: 'icons' },
		},
		...tags.map(([id, tag]) => {
			const content = tagDiscoveryContent[id];
			const group = taxonomy.tagGroups[id.split('/')[0]];
			const duplicateLabel = tags.some(
				([otherId, other]) => otherId !== id && other.label === tag.label,
			);
			const label =
				duplicateLabel && group ? `${tag.label} ${group.label}` : tag.label;
			return {
				count: counts.tags[id] ?? 0,
				description:
					content?.description ??
					`Browse open-source ${label.toLowerCase()} fonts. Preview your text, compare families, and self-host with Fontsource.`,
				heading: `${label} Fonts`,
				intro:
					content?.intro ??
					`Explore font families tagged ${label.toLowerCase()}. Compare their styles with your own text and find a typeface for your next project.`,
				kind: 'tag' as const,
				label,
				path: `/tags/${id}`,
				routeState: { tags: id },
			};
		}),
		{
			count: counts.variable,
			description: variableDiscoveryContent.description,
			heading: 'Variable Fonts',
			intro: variableDiscoveryContent.intro,
			kind: 'variable' as const,
			label: 'Variable',
			path: '/variable-fonts',
			routeState: { variable: true },
		},
	];

	return pages
		.filter(
			(page) =>
				page.count >= (page.kind === 'variable' ? MIN_DISCOVERY_FAMILIES : 1),
		)
		.sort((a, b) => a.heading.localeCompare(b.heading));
};
