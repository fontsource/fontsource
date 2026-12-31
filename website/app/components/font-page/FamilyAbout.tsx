import type {
	GetSourceCapabilitiesResponse,
	GetTaxonomyResponse,
	GetVariableFontResponse,
	ListAxesResponse,
	ListLanguagesResponse,
} from '@fontsource-utils/api';
import { Tooltip, VisuallyHidden } from '@mantine/core';
import { useIntersection } from '@mantine/hooks';
import { useState } from 'react';
import { Link, useLocation } from 'react-router';

import { IconCopy, IconExternal } from '@/components/icons';
import { useCopyFeedback } from '@/design-system/controls/CopyAction';
import { useFontPreview, usePendingPreview } from '@/hooks/useFontPreview';
import { sourceUrl } from '@/utils/cdn';
import {
	formatFontLabel,
	formatWeightLabel,
	getSourceFormats,
	tagLabel,
} from '@/utils/font-labels';
import type { FontPageMetadata } from '@/utils/font-package';
import {
	getDefaultRegistryPreviewSource,
	getFamilyWeightLabel,
	getFontFamilyStack,
	getFontPreviewFamily,
	getRegistrySourcePreviewFamily,
	getWeightPreview,
	specimenSubset,
} from '@/utils/font-preview';
import { getFontDisplayName } from '@/utils/font-summary';
import { getSupportedRegistryPreviewText } from '@/utils/language/language';
import {
	familyReplacements,
	getCharacterCoverage,
	getRegistryContent,
	getRegistryFamilyKind,
	getRegistrySourcePreviewStyle,
	isRegistryTextSupported,
	type RegistryFamily,
	type RegistrySource,
	usesNameLigatures,
} from '@/utils/registry';
import classes from './FamilyAbout.module.css';
import {
	SearchableAxisList,
	SearchableFeatureList,
} from './FamilyMetadataLists';
import { familyNavigation } from './FamilyPageShell';
import { PreviewFont } from './PreviewFont';
import { RegistryMarkdown } from './RegistryMarkdown';
import { SearchableLanguageList } from './SearchableLanguageList';

interface FamilyAboutProps {
	metadata: FontPageMetadata;
	previewStylesheet: string;
	variable?: GetVariableFontResponse;
	registry: RegistryFamily;
	languages: ListLanguagesResponse;
	scriptLabels: Record<string, string>;
	axisRegistry: ListAxesResponse;
	taxonomy: GetTaxonomyResponse;
	capabilities: GetSourceCapabilitiesResponse;
	monthlyUsage: {
		provider: string;
		compact: string;
		exact: string;
		unit: string;
	}[];
}

const formatDate = (value?: string) => {
	if (!value) {
		return;
	}
	const date = new Date(`${value}T00:00:00Z`);
	if (Number.isNaN(date.valueOf())) {
		return value;
	}
	return new Intl.DateTimeFormat('en', {
		year: 'numeric',
		month: 'short',
		day: 'numeric',
		timeZone: 'UTC',
	}).format(date);
};

const getSourceSnapshotUrl = (
	repository: string,
	revision: string,
	path: string,
) => {
	const encodedPath = path.split('/').map(encodeURIComponent).join('/');
	return `${repository.replace(/\/$/, '')}/blob/${encodeURIComponent(revision)}/${encodedPath}`;
};

const getSourceWeightLabel = (source: RegistrySource) => {
	if (typeof source.weight === 'number') {
		return formatWeightLabel(source.weight);
	}

	return `${source.weight.min}–${source.weight.max} weight`;
};

const SourceFileItem = ({
	source,
	snapshotUrl,
}: {
	source: RegistrySource;
	snapshotUrl?: string;
}) => {
	const clipboard = useCopyFeedback();
	const copyLabel = clipboard.feedback ?? 'Copy checksum';

	return (
		<li>
			<div className={classes.sourceFileDetails}>
				<strong>
					<a
						className={classes.externalLink}
						href={snapshotUrl ?? sourceUrl(source.sha256)}
						target="_blank"
						rel="noreferrer"
						aria-label={`View ${source.filename} source file`}
					>
						<span>{source.filename}</span>
						<IconExternal aria-hidden height={14} />
					</a>
				</strong>
				<span className={classes.sourceFileMeta}>
					{formatFontLabel(source.type)} · {formatFontLabel(source.style)} ·{' '}
					{getSourceWeightLabel(source)}
					{source.fontVersion ? ` · ${source.fontVersion}` : ''} ·{' '}
					{(source.size / 1024).toFixed(0)} KB
				</span>
			</div>
			<Tooltip
				multiline
				w={360}
				withArrow
				openDelay={300}
				closeDelay={100}
				events={{ hover: true, focus: true, touch: true }}
				classNames={{ tooltip: classes.checksumTooltip }}
				label={source.sha256}
			>
				<button
					type="button"
					className={classes.sourceChecksum}
					aria-label={`Copy checksum for ${source.filename}`}
					onClick={() => clipboard.copy(source.sha256)}
				>
					<IconCopy aria-hidden height={16} stroke="currentColor" />
					<span aria-live="polite" aria-atomic="true">
						{copyLabel}
					</span>
				</button>
			</Tooltip>
		</li>
	);
};

export const FamilyAbout = ({
	metadata,
	previewStylesheet,
	variable,
	registry,
	languages,
	scriptLabels,
	axisRegistry,
	taxonomy,
	capabilities,
	monthlyUsage,
}: FamilyAboutProps) => {
	const location = useLocation();
	const displayName = getFontDisplayName(metadata, registry);
	const hasCatalog = Boolean(registry.symbols);
	const hasNamedLigatures = usesNameLigatures(registry);
	const familyKind = getRegistryFamilyKind(registry);
	const content = getRegistryContent(registry);
	const description = content?.description?.trim();
	const article = content?.article?.trim();
	const introduction =
		description ??
		article ??
		`${displayName} is an open-source ${formatFontLabel(metadata.category).toLowerCase()} family distributed by Fontsource.`;
	const story =
		description && article && article !== description
			? article.startsWith(description)
				? article.slice(description.length).trim()
				: article
			: '';

	const source = getDefaultRegistryPreviewSource(registry);
	// Wait until the weight list approaches the viewport before loading its faces.
	const { ref: weightsRef, entry } = useIntersection<HTMLUListElement>({
		rootMargin: '600px',
	});
	const [showWeights, setShowWeights] = useState(false);
	if (!showWeights && entry?.isIntersecting) {
		setShowWeights(true);
	}
	const useFamilyName =
		!registry.sampleText &&
		!hasCatalog &&
		(!registry.primaryScript || registry.primaryScript === 'Latn') &&
		isRegistryTextSupported(displayName, getCharacterCoverage(capabilities));
	const specimenText = useFamilyName
		? displayName
		: getSupportedRegistryPreviewText(
				{ ...registry, ...metadata },
				'short',
				languages,
				capabilities,
			);
	const weightSpecimenText = useFamilyName
		? displayName
		: specimenText.split(/\s+/u)[0];

	const subset = specimenSubset(source, specimenText);
	const packageFamily = getFontPreviewFamily(metadata, Boolean(variable));
	const previewFamily = source
		? getRegistrySourcePreviewFamily(source, subset)
		: packageFamily;
	const weights =
		showWeights && metadata.weights.length > 1
			? getWeightPreview(registry)
			: undefined;
	const weightStack =
		weights &&
		getFontFamilyStack(
			{ ...metadata, family: weights.family },
			false,
			registry,
		);
	const fontFamily = getFontFamilyStack(
		{ ...metadata, family: previewFamily },
		false,
		registry,
	);

	const specimenStyle = {
		fontFamily,
		fontFeatureSettings: hasNamedLigatures ? '"liga"' : undefined,
	};
	const { fontStyle } = getRegistrySourcePreviewStyle(source);
	const status = useFontPreview({
		family: previewFamily,
		style: fontStyle,
		weights: [600],
		text: specimenText,
	});
	const pending = usePendingPreview(status);
	const classifications = registry.classifications.map((id) => ({
		id,
		label: taxonomy.classifications[id]?.label,
	}));
	const tags = registry.tags.map((id) => ({
		id,
		label: tagLabel(taxonomy, id),
	}));
	const languageCount = registry.languages.length;
	const languageLabel =
		languageCount === 1
			? '1 language'
			: `${languageCount.toLocaleString('en')} languages`;
	const primaryLanguage = languages.find(
		(language) => language.id === registry.primaryLanguage,
	);
	const axes = Object.entries(variable?.axes ?? {});
	const sources = registry.sources;
	const sourceFormats = getSourceFormats(sources);
	const repository = registry.project?.repository ?? metadata.source;
	const homepage = registry.project?.homepage
		? new URL(registry.project.homepage)
		: undefined;
	const agreement = registry.provenance.rfn?.agreement;
	const provenanceRepository =
		registry.provenance.type === 'github'
			? registry.provenance.repository
			: undefined;
	const provenanceRevision =
		registry.provenance.type === 'github'
			? registry.provenance.revision
			: undefined;
	const replacements = familyReplacements(registry);
	const provider = registry.provider;
	const providerLabel = ['google', 'google-icons'].includes(provider)
		? 'Google Fonts'
		: formatFontLabel(provider);
	const updated = formatDate(registry.sourceModified);
	const featureTags = Array.from(
		new Set([...capabilities.features.gsub, ...capabilities.features.gpos]),
	).sort();
	let coverageDescription =
		'Language coverage isn’t listed. Character subsets don’t guarantee full support for a language.';
	if (hasCatalog) {
		coverageDescription = hasNamedLigatures
			? 'This family includes a catalog of named symbol ligatures and their Unicode mappings.'
			: 'This family includes a catalog of mapped symbols.';
	} else if (primaryLanguage) {
		coverageDescription = `${primaryLanguage.preferredName ?? primaryLanguage.name} is listed as the primary language.`;
	} else if (registry.primaryScript) {
		coverageDescription = `${scriptLabels[registry.primaryScript]} is the primary writing system.`;
	} else if (languageCount > 0) {
		coverageDescription = `${languageLabel} ${languageCount === 1 ? 'is' : 'are'} listed for this family.`;
	}
	return (
		<section className={classes.page} aria-labelledby="about-heading">
			{source && <PreviewFont source={source} subset={subset} />}
			{weights && <style>{weights.css}</style>}
			{!source && <link rel="stylesheet" href={previewStylesheet} />}

			<div className={classes.intro}>
				<div className={classes.story}>
					<h2 id="about-heading">About {displayName}.</h2>
					<div className={classes.prose}>
						<RegistryMarkdown value={introduction} />
					</div>
					<div
						className={classes.specimen}
						style={{
							...specimenStyle,
							fontStyle,
							opacity: pending ? 0 : undefined,
						}}
						data-category={metadata.category}
						data-family-kind={familyKind}
						role="img"
						aria-label={`${displayName} specimen`}
					>
						{specimenText}
					</div>
				</div>

				<dl className={classes.facts}>
					{registry.designer && (
						<div>
							<dt>Designer</dt>
							<dd>{registry.designer}</dd>
						</div>
					)}
					{homepage && (
						<div>
							<dt>Website</dt>
							<dd>
								<a
									className={classes.externalLink}
									href={homepage.href}
									target="_blank"
									rel="noreferrer"
								>
									{homepage.hostname}
									<IconExternal aria-hidden height={14} />
								</a>
							</dd>
						</div>
					)}
					<div>
						<dt>Classification</dt>
						<dd>
							{classifications.map((classification, index) => (
								<span key={classification.id}>
									{index > 0 && ', '}
									{classification.label ? (
										<Link to={`/categories/${classification.id}`}>
											{classification.label}
										</Link>
									) : (
										classification.id
									)}
								</span>
							))}
						</dd>
					</div>
					<div>
						<dt>Coverage</dt>
						<dd>
							{hasCatalog
								? hasNamedLigatures
									? 'Named symbol catalog'
									: 'Symbol catalog'
								: languageCount > 0
									? languageLabel
									: 'Not listed'}
						</dd>
					</div>
					<div>
						<dt>Package release</dt>
						<dd>{metadata.version}</dd>
					</div>
					{updated && (
						<div>
							<dt>Updated</dt>
							<dd>{updated}</dd>
						</div>
					)}
					{monthlyUsage.length > 0 && (
						<div>
							<dt>Monthly usage</dt>
							<dd>
								<ul className={classes.usageStats}>
									{monthlyUsage.map(({ provider, compact, exact, unit }) => (
										<li key={provider}>
											<span>{provider}</span>
											<span className={classes.usageValue}>
												<span aria-hidden="true">
													{compact} {unit}
												</span>
												<VisuallyHidden>
													{exact} {unit} last month
												</VisuallyHidden>
											</span>
										</li>
									))}
								</ul>
							</dd>
						</div>
					)}
					<div>
						<dt>License</dt>
						<dd>
							<a href="#license">{registry.license.id}</a>
						</dd>
					</div>
				</dl>
			</div>

			{tags.length > 0 && (
				<section className={classes.taxonomy} aria-labelledby="tags-heading">
					<div>
						<h2 id="tags-heading">Style and character</h2>
					</div>
					<ul>
						{tags.map((tag) => (
							<li key={tag.id}>
								{tag.label ? (
									<Link to={`/tags/${tag.id}`}>{tag.label}</Link>
								) : (
									tag.id
								)}
							</li>
						))}
					</ul>
				</section>
			)}

			{story && (
				<article className={classes.article}>
					<h2>The story</h2>
					<div className={classes.prose}>
						<RegistryMarkdown value={story} />
					</div>
				</article>
			)}

			<section
				className={classes.capabilities}
				aria-labelledby="coverage-heading"
			>
				<div className={classes.sectionHeading}>
					<div>
						<h2 id="coverage-heading">Characters and features</h2>
					</div>
					<Link
						to={`/fonts/${metadata.id}/glyphs`}
						state={familyNavigation(location, false)}
					>
						Explore glyphs →
					</Link>
				</div>

				<div className={classes.capabilityGrid}>
					<div
						className={`${classes.capabilityPanel} ${classes.languagePanel}`}
					>
						<h3>Language and character coverage</h3>
						{(hasCatalog ||
							primaryLanguage ||
							registry.primaryScript ||
							!languageCount ||
							languages.length <= 12) && <p>{coverageDescription}</p>}
						{languages.length > 0 ? (
							<SearchableLanguageList
								familyId={metadata.id}
								languages={languages}
								scriptLabels={scriptLabels}
							/>
						) : null}
					</div>

					<div
						className={`${classes.capabilityPanel} ${classes.axisPanel} ${featureTags.length === 0 ? classes.fullWidthPanel : ''}`}
					>
						<h3>
							{metadata.variable ? 'Styles and axes' : 'Styles and weights'}
						</h3>
						<p className={classes.styleSummary}>
							{getFamilyWeightLabel(metadata, source?.weight)} ·{' '}
							{metadata.styles.map(formatFontLabel).join(', ')}
						</p>
						{axes.length > 0 ? (
							<>
								<p className={classes.axisIntro}>
									Variable axes let you fine-tune the design between the values
									shown.
								</p>
								<SearchableAxisList
									familyId={metadata.id}
									axes={axes}
									axisRegistry={axisRegistry}
								/>
							</>
						) : metadata.variable ? (
							<p>This variable font does not publish axis details.</p>
						) : (
							<>
								<p className={classes.axisIntro}>
									Each weight is provided as a separate font file.
								</p>
								<ul ref={weightsRef} className={classes.weightList}>
									{metadata.weights.map((weight) => (
										<li key={weight}>
											<span
												aria-hidden="true"
												className={classes.weightSample}
												style={{
													...specimenStyle,
													fontFamily: weightStack ?? fontFamily,
													fontWeight: weight,
												}}
											>
												{weightSpecimenText}
											</span>
											<span className={classes.weightLabel}>
												{formatWeightLabel(weight)}
											</span>
										</li>
									))}
								</ul>
							</>
						)}
					</div>

					{featureTags.length > 0 && (
						<div className={classes.capabilityPanel}>
							<h3>OpenType features</h3>
							<p>Availability can vary between files.</p>
							<SearchableFeatureList
								familyId={metadata.id}
								featureTags={featureTags}
							/>
						</div>
					)}
				</div>
			</section>

			<section
				className={classes.license}
				id="license"
				aria-labelledby="license-heading"
			>
				<div className={classes.sectionHeading}>
					<div>
						<h2 id="license-heading">License</h2>
					</div>
					<a
						className={classes.externalLink}
						href={registry.license.url}
						target="_blank"
						rel="noreferrer"
					>
						View license source
						<IconExternal aria-hidden height={14} />
					</a>
				</div>

				<div className={classes.licenseDocument}>
					{registry.license.attribution && (
						<div className={classes.licenseAttribution}>
							<strong>Attribution</strong>
							<p>{registry.license.attribution}</p>
						</div>
					)}
					<section
						className={classes.licenseText}
						aria-label={`${registry.license.id} license text`}
						// biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need to scroll the bounded license document independently.
						tabIndex={0}
					>
						<pre>{registry.license.text}</pre>
					</section>
				</div>
			</section>

			<section
				className={classes.provenance}
				aria-labelledby="provenance-heading"
			>
				<div className={classes.sectionHeading}>
					<div>
						<h2 id="provenance-heading">Provenance</h2>
						<p>Where the files came from and what Fontsource distributes.</p>
					</div>
					<a
						className={classes.externalLink}
						href={repository}
						target="_blank"
						rel="noreferrer"
					>
						View upstream project
						<IconExternal aria-hidden height={14} />
					</a>
				</div>

				<dl className={classes.sourceSummary}>
					<div>
						<dt>Provider</dt>
						<dd>{providerLabel}</dd>
					</div>
					{sources.length > 0 && (
						<div>
							<dt>Source files</dt>
							<dd>{sources.length}</dd>
						</div>
					)}
					{sourceFormats.length > 0 && (
						<div>
							<dt>Formats</dt>
							<dd>{sourceFormats.join(', ')}</dd>
						</div>
					)}
					{provenanceRevision && provenanceRepository && (
						<div>
							<dt>Revision</dt>
							<dd>
								<a
									href={`${provenanceRepository.replace(/\/$/, '')}/commit/${provenanceRevision}`}
									target="_blank"
									rel="noreferrer"
								>
									<code>{provenanceRevision.slice(0, 10)}</code>
								</a>
							</dd>
						</div>
					)}
					{agreement && (
						<div>
							<dt>Reserved Font Name</dt>
							<dd>
								<a
									href={`https://github.com/fontsource/font-files/blob/main/rfn/${agreement}.toml`}
									target="_blank"
									rel="noreferrer"
								>
									<code>{agreement}</code>
								</a>
							</dd>
						</div>
					)}
				</dl>

				{sources.length > 0 && (
					<div className={classes.sourceFiles}>
						<ul aria-label="Source files">
							{sources.map((source) => (
								<SourceFileItem
									key={source.sha256}
									source={source}
									snapshotUrl={
										provenanceRepository && provenanceRevision
											? getSourceSnapshotUrl(
													provenanceRepository,
													provenanceRevision,
													source.path,
												)
											: undefined
									}
								/>
							))}
						</ul>
					</div>
				)}
			</section>

			{replacements.length > 0 && (
				<section className={classes.related} aria-labelledby="related-heading">
					<div className={classes.sectionHeading}>
						<div>
							<h2 id="related-heading">Recommended replacements</h2>
						</div>
					</div>
					<ul>
						{replacements.map(({ id, family }) => (
							<li key={id}>
								<Link to={`/fonts/${id}`}>
									<strong>{family}</strong>
								</Link>
							</li>
						))}
					</ul>
				</section>
			)}
		</section>
	);
};
