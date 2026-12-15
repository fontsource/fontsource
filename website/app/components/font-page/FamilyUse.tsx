import type { FontStyle } from '@fontsource-utils/core/css';
import { SegmentedControl, Tabs, VisuallyHidden } from '@mantine/core';
import { useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import invariant from 'tiny-invariant';

import { CarbonAd } from '@/components/CarbonAd';
import { CopyCodeBlock } from '@/components/code/CopyCodeBlock';
import { PackageManagerCode } from '@/components/code/PackageManagerCode';
import { IconDownload, IconExternal } from '@/components/icons';
import { SubsetAction } from '@/components/tools/SubsetAction';
import { getJsDelivrPackageUrl } from '@/utils/cdn';
import { publishedDownloadQuery } from '@/utils/download';
import {
	fontWeightNames,
	formatFontLabel,
	getAxisLabel,
} from '@/utils/font-labels';
import type { FontPackage } from '@/utils/font-package';
import type { RegistryFamily } from '@/utils/registry';
import classes from './FamilyUse.module.css';
import {
	buildFamilyUsageCSS,
	buildFamilyUseCSS,
	type FontDisplay,
	fontDisplays,
	sharedVariableWeights,
	staticWeights,
} from './family-use-css';

interface FamilyUseProps {
	packages: { static?: FontPackage; variable?: FontPackage };
	registry?: RegistryFamily;
}

type Method = 'package' | 'cdn';
type AcquisitionPath = 'download' | 'web';
type FamilyFormat = 'variable' | 'static';
type NavigationParameter = 'tab' | 'method' | 'setup';

const navigationDefaults: Record<NavigationParameter, string> = {
	tab: 'download',
	method: 'package',
	setup: 'simple',
};

interface RequiredOptionGroupProps<T extends number | string> {
	description: string;
	id: string;
	legend: string;
	onChange: (value: T) => void;
	options: readonly T[];
	selected: readonly T[];
	single?: boolean;
	toLabel: (value: T) => string;
}

const RequiredOptionGroup = <T extends number | string>({
	description,
	id,
	legend,
	onChange,
	options,
	selected,
	single,
	toLabel,
}: RequiredOptionGroupProps<T>) => (
	<fieldset className={classes.optionGroup} aria-describedby={`${id}-help`}>
		<legend>{legend}</legend>
		<p className={classes.selectionHelp} id={`${id}-help`}>
			{description}
		</p>
		<div>
			{options.map((option) => {
				const checked = selected.includes(option);
				const inputId = `${id}-${option}`;

				return (
					<label htmlFor={inputId} key={option}>
						<input
							id={inputId}
							type={single ? 'radio' : 'checkbox'}
							name={single ? id : undefined}
							checked={checked}
							disabled={!single && checked && selected.length === 1}
							onChange={() => onChange(option)}
						/>
						<span>{toLabel(option)}</span>
					</label>
				);
			})}
		</div>
	</fieldset>
);

const toggleRequiredValue = <T,>(selected: T[], value: T, available: T[]) => {
	const next = selected.includes(value)
		? selected.length === 1
			? selected
			: selected.filter((item) => item !== value)
		: [...selected, value];
	return available.filter((item) => next.includes(item));
};

const sameValues = <T,>(left: T[], right: T[]) =>
	left.length === right.length && left.every((value) => right.includes(value));

const getWeightLabel = (weight: number) =>
	fontWeightNames[weight]
		? `${weight} ${fontWeightNames[weight]}`
		: String(weight);

export const FamilyUse = ({ packages, registry }: FamilyUseProps) => {
	const [searchParams, setSearchParams] = useSearchParams();
	const location = useLocation();
	const [format, setFormat] = useState<FamilyFormat>(
		packages.variable ? 'variable' : 'static',
	);
	const selectedPackage = packages[format];
	const isVariable = format === 'variable';
	invariant(selectedPackage, 'Selected package is unavailable');
	const metadata = selectedPackage.metadata;
	const { manifest } = selectedPackage;
	const customSetup =
		Boolean(manifest) && searchParams.get('setup') === 'custom';
	const faces = manifest?.faces ?? [];
	const rootFace = manifest && faces[manifest.entrypoints['index.css'][0]];
	const recommendedStyle =
		rootFace?.style ??
		(metadata.styles.includes('normal') ? 'normal' : metadata.styles[0]);
	const recommendedWeight =
		typeof rootFace?.weight === 'number'
			? rootFace.weight
			: metadata.weights.includes(400)
				? 400
				: (metadata.weights[0] ?? 400);
	const availableAxes = [
		...new Set(faces.flatMap(({ axisKey }) => (axisKey ? [axisKey] : []))),
	];
	const defaultAxis = rootFace?.axisKey ?? availableAxes[0];

	const path: AcquisitionPath =
		!registry || searchParams.get('tab') === 'web' ? 'web' : 'download';
	const method: Method =
		searchParams.get('method') === 'cdn' ? 'cdn' : 'package';

	const setNavigationChoice = (
		parameter: NavigationParameter,
		value: string,
	) => {
		const next = new URLSearchParams(searchParams);
		if (value === navigationDefaults[parameter]) {
			next.delete(parameter);
		} else {
			next.set(parameter, value);
		}
		setSearchParams(next, {
			state: location.state,
			flushSync: true,
			preventScrollReset: true,
		});
	};
	const [selectedStyles, setSelectedStyles] = useState<FontStyle[]>([]);
	const [selectedWeights, setSelectedWeights] = useState<number[]>([]);
	const [axisOverride, setAxis] = useState<string>();
	const [fontDisplay, setFontDisplay] = useState<FontDisplay>('swap');
	const selectedAxis = customSetup
		? (axisOverride ?? defaultAxis)
		: defaultAxis;
	const availableStyles = metadata.styles
		.filter((style) =>
			faces.some(
				(face) => face.axisKey === selectedAxis && face.style === style,
			),
		)
		.sort((a, b) => Number(b === 'normal') - Number(a === 'normal'));
	const singleStyle =
		availableStyles.length > 1 &&
		(isVariable
			? !sharedVariableWeights(faces, selectedAxis, availableStyles)
			: !staticWeights(faces, availableStyles).length);
	const chosenStyles = availableStyles.filter((style) =>
		selectedStyles.includes(style),
	);
	const defaultStyle = availableStyles.includes(recommendedStyle)
		? recommendedStyle
		: availableStyles[0];
	const styles =
		customSetup && chosenStyles.length
			? singleStyle
				? chosenStyles.slice(0, 1)
				: chosenStyles
			: [defaultStyle ?? recommendedStyle];
	const availableWeights = isVariable
		? metadata.weights
		: staticWeights(faces, styles);
	const chosenWeights = availableWeights.filter((weight) =>
		selectedWeights.includes(weight),
	);
	const weights =
		customSetup && chosenWeights.length
			? chosenWeights
			: availableWeights.includes(recommendedWeight)
				? [recommendedWeight]
				: availableWeights.slice(0, 1);

	const primaryStyle = styles[0] ?? recommendedStyle;
	const primaryWeight = weights[0] ?? recommendedWeight;
	const isDefaultSetup =
		sameValues(styles, [recommendedStyle]) &&
		fontDisplay === 'swap' &&
		(isVariable
			? selectedAxis === defaultAxis
			: sameValues(weights, [recommendedWeight]));
	const packageName = isVariable
		? `@fontsource-variable/${metadata.id}`
		: `@fontsource/${metadata.id}`;
	const packageVersion = selectedPackage.version;
	const downloadQuery = publishedDownloadQuery({
		static: packages.static?.version,
		variable: packages.variable?.version,
	});
	const npmPackageUrl = `https://www.npmjs.com/package/${packageName}`;
	const jsDelivrPackagePageUrl = `https://www.jsdelivr.com/package/npm/${packageName}`;
	const fontFaceCSS =
		customSetup && manifest
			? buildFamilyUseCSS({
					manifest,
					id: metadata.id,
					version: packageVersion,
					styles,
					weights,
					axis: selectedAxis,
					display: fontDisplay,
					delivery: method,
				})
			: '';
	const standardImport =
		method === 'package'
			? `import '${packageName}';`
			: `@import url('${getJsDelivrPackageUrl(
					packageName,
					packageVersion,
					'index.css',
				)}');`;
	const bounds = isVariable
		? sharedVariableWeights(faces, selectedAxis, styles)
		: undefined;
	const minWeight = bounds?.min ?? primaryWeight;
	const maxWeight = bounds?.max ?? primaryWeight;

	const variableWeightRange =
		minWeight < maxWeight ? `${minWeight}–${maxWeight}` : undefined;
	const usageCSS = !manifest
		? buildFamilyUsageCSS(metadata, isVariable)
		: buildFamilyUsageCSS(
				metadata,
				isVariable,
				isVariable
					? Math.min(maxWeight, Math.max(minWeight, primaryWeight))
					: primaryWeight,
				primaryStyle,
			);
	const usageDescription = !manifest
		? 'Apply the family from the imported stylesheet.'
		: isVariable
			? variableWeightRange
				? `Apply the family, then choose any font weight from ${variableWeightRange}.`
				: `Apply the family at weight ${minWeight}.`
			: `Apply the selected ${getWeightLabel(primaryWeight).toLowerCase()} ${primaryStyle} face.`;
	const developerResources = (
		<nav className={classes.resourceLinks} aria-label="Developer resources">
			<a href={npmPackageUrl} target="_blank" rel="noreferrer">
				View on npm
				<IconExternal aria-hidden height={15} stroke="currentColor" />
				<VisuallyHidden> (opens in a new tab)</VisuallyHidden>
			</a>
			<a href={jsDelivrPackagePageUrl} target="_blank" rel="noreferrer">
				Browse on jsDelivr
				<IconExternal aria-hidden height={15} stroke="currentColor" />
				<VisuallyHidden> (opens in a new tab)</VisuallyHidden>
			</a>
			<Link to="/docs/getting-started/install">
				Read the installation guide
			</Link>
		</nav>
	);
	const resetOptions = () => {
		setSelectedStyles([]);
		setSelectedWeights([]);
		setAxis(undefined);
		setFontDisplay('swap');
	};
	const formatDescription = isVariable
		? variableWeightRange
			? `Covers weights ${variableWeightRange} in the selected styles.`
			: `The selected axes use weight ${minWeight}.`
		: 'Creates CSS for only the fixed weights and styles you select.';
	const packageImportLead = (
		<>
			<Link to="/docs/getting-started/install">Import once</Link> in your app
			entry file.
		</>
	);
	const unicodeRangeLink = (
		<a
			href="https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@font-face/unicode-range"
			target="_blank"
			rel="noreferrer"
		>
			unicode ranges
		</a>
	);
	const standardImportDescription = !manifest ? (
		method === 'package' ? (
			packageImportLead
		) : (
			'Add this to your CSS.'
		)
	) : isVariable ? (
		<>
			{method === 'package' ? packageImportLead : 'Add this to your CSS.'}{' '}
			{variableWeightRange
				? `The stylesheet covers weights ${variableWeightRange}.`
				: `The stylesheet uses weight ${minWeight}.`}{' '}
			The browser uses {unicodeRangeLink} to fetch the characters it needs.
		</>
	) : method === 'package' ? (
		<>
			{packageImportLead} The package provides the default face and handles{' '}
			{unicodeRangeLink} automatically.
		</>
	) : (
		<>
			Add this to your CSS. The aggregate stylesheet includes all{' '}
			{unicodeRangeLink} required by the font.
		</>
	);
	const fontFaceExplanation =
		method === 'package'
			? 'Paste this into a stylesheet after installing the package. Your bundler resolves the local font files.'
			: 'Paste this version-pinned CSS into your project. Font files load from jsDelivr.';
	return (
		<section className={classes.page} aria-labelledby="use-heading">
			<div className={classes.heading}>
				<div>
					<h2 id="use-heading">
						{registry ? 'Download' : 'Install'} {metadata.family}
					</h2>
					<p>
						{registry
							? 'Download the font family for design apps, or add it to your website.'
							: 'The original files are unavailable. You can still use the published web font.'}
					</p>
				</div>
				<CarbonAd layout="horizontal" slotClassName={classes.headingSponsor} />
			</div>
			<Tabs
				className={classes.acquisition}
				value={path}
				onChange={(value) => {
					if (value && value !== path) {
						setNavigationChoice('tab', value);
					}
				}}
			>
				<Tabs.List className={classes.taskTabs} grow>
					<Tabs.Tab value="download" disabled={!registry}>
						<span className={classes.taskTabLabel}>
							<strong>Download files</strong>
							<small className={classes.taskTabDesktop}>
								For design apps, desktop, and self-hosting
							</small>
							<small className={classes.taskTabCompact}>
								Design and desktop
							</small>
						</span>
					</Tabs.Tab>
					<Tabs.Tab value="web">
						<span className={classes.taskTabLabel}>
							<strong>Developer setup</strong>
							<small className={classes.taskTabDesktop}>
								For packages, frameworks, and websites
							</small>
							<small className={classes.taskTabCompact}>
								Packages and websites
							</small>
						</span>
					</Tabs.Tab>
				</Tabs.List>

				{registry && (
					<Tabs.Panel className={classes.taskPanel} value="download">
						<div className={classes.downloadPanel}>
							<div className={classes.downloadDetails}>
								<h3>Complete family (.zip)</h3>
								<p className={classes.downloadOutcome}>
									Ready for design apps, desktop use, and self-hosting.
								</p>
								<p className={classes.downloadContents}>
									Includes original fonts and their license in{' '}
									<code>desktop/</code>, plus optimized fonts and CSS in{' '}
									<code>web/</code>.
								</p>
							</div>
							<div className={classes.downloadAction}>
								{downloadQuery ? (
									<a
										className={classes.primaryButton}
										href={`/fonts/${metadata.id}/download?${downloadQuery}`}
										target="_blank"
										rel="noreferrer"
									>
										<IconDownload
											aria-hidden
											height={18}
											stroke="currentColor"
										/>
										Download complete family (.zip)
										<VisuallyHidden> (opens in a new tab)</VisuallyHidden>
									</a>
								) : (
									<p className={classes.downloadOutcome}>
										The family ZIP is currently unavailable.
									</p>
								)}
								<Link
									className={classes.licenseLink}
									to={`/fonts/${metadata.id}/about#license`}
								>
									Read the {registry.license.id} license
								</Link>
							</div>
						</div>
						{!registry.symbols && (
							<div className={classes.customDownload}>
								<div className={classes.downloadDetails}>
									<h3>Custom webfont</h3>
									<p>
										Choose which characters to keep and get a WOFF2 file with
										CSS.
									</p>
								</div>
								<SubsetAction registry={registry} />
							</div>
						)}
					</Tabs.Panel>
				)}

				<Tabs.Panel className={classes.taskPanel} value="web">
					<div className={classes.webPanel}>
						<div className={classes.deliveryHeader}>
							<fieldset className={classes.controlGroup}>
								<legend className={classes.controlLabel}>Delivery</legend>
								<SegmentedControl<Method>
									className={classes.methodSwitch}
									fullWidth
									value={method}
									data={[
										{ label: 'Package', value: 'package' },
										{ label: 'CDN', value: 'cdn' },
									]}
									onChange={(value) => setNavigationChoice('method', value)}
								/>
							</fieldset>
							{packages.static && packages.variable && (
								<fieldset className={classes.controlGroup}>
									<legend className={classes.controlLabel}>Font type</legend>
									<SegmentedControl<FamilyFormat>
										className={classes.formatControl}
										fullWidth
										value={format}
										data={[
											{ label: 'Variable', value: 'variable' },
											{ label: 'Static', value: 'static' },
										]}
										onChange={(value) => {
											setFormat(value);
											resetOptions();
										}}
									/>
								</fieldset>
							)}
							{manifest && (
								<fieldset className={classes.controlGroup}>
									<legend className={classes.controlLabel}>CSS output</legend>
									<SegmentedControl<'simple' | 'custom'>
										className={classes.setupSwitch}
										fullWidth
										value={customSetup ? 'custom' : 'simple'}
										data={[
											{ label: 'Standard', value: 'simple' },
											{ label: 'Custom CSS', value: 'custom' },
										]}
										onChange={(value) => setNavigationChoice('setup', value)}
									/>
								</fieldset>
							)}

							<p className={classes.deliveryNote}>
								{method === 'package'
									? customSetup
										? 'Install the package, then generate explicit font-face CSS for the files you choose.'
										: 'Install the package and import its standard stylesheet. Your app serves the font files.'
									: customSetup
										? 'Generate version-pinned font-face CSS for the files you choose. Fonts load from jsDelivr.'
										: 'Load the standard stylesheet from jsDelivr. No package manager or build step is needed.'}
							</p>
						</div>

						{customSetup && (
							<div className={classes.configuration}>
								<div className={classes.configurationHeading}>
									<div>
										<strong>Custom font setup</strong>
										<span>
											Choose the files and loading behavior your project needs.
										</span>
									</div>
									{!isDefaultSetup && (
										<button
											type="button"
											className={classes.resetButton}
											onClick={resetOptions}
										>
											Reset options
										</button>
									)}
								</div>

								<p className={classes.formatSummary}>{formatDescription}</p>

								{availableStyles.length > 1 && (
									<RequiredOptionGroup
										description={
											singleStyle
												? 'Choose one style. These styles have different weights.'
												: 'Choose one or more. At least one is required.'
										}
										single={singleStyle}
										id={`${metadata.id}-style`}
										legend="Styles"
										onChange={(style) =>
											setSelectedStyles(
												singleStyle
													? [style]
													: toggleRequiredValue(styles, style, availableStyles),
											)
										}
										options={availableStyles}
										selected={styles}
										toLabel={formatFontLabel}
									/>
								)}

								{!isVariable && availableWeights.length > 1 && (
									<RequiredOptionGroup
										description="Choose one or more weights. At least one is required."
										id={`${metadata.id}-weight`}
										legend="Weights"
										onChange={(weight) =>
											setSelectedWeights(
												toggleRequiredValue(weights, weight, availableWeights),
											)
										}
										options={availableWeights}
										selected={weights}
										toLabel={getWeightLabel}
									/>
								)}

								{isVariable && availableAxes.length > 1 && (
									<RequiredOptionGroup
										description="Choose one axis bundle."
										single
										id={`${metadata.id}-active-axis`}
										legend="Variable axes"
										onChange={(axis) => setAxis(axis)}
										options={availableAxes}
										selected={[selectedAxis]}
										toLabel={(axis) =>
											axis === 'standard'
												? 'Standard axes'
												: axis === 'full'
													? 'All axes'
													: getAxisLabel(axis)
										}
									/>
								)}

								<fieldset className={classes.optionGroup}>
									<legend>Font display</legend>
									<p className={classes.selectionHelp}>
										Swap shows fallback text immediately. Change this only when
										your loading strategy needs different behavior.
									</p>
									<div>
										{fontDisplays.map((display) => (
											<label
												htmlFor={`${metadata.id}-display-${display}`}
												key={display}
											>
												<input
													id={`${metadata.id}-display-${display}`}
													type="radio"
													name={`${metadata.id}-font-display`}
													checked={fontDisplay === display}
													onChange={() => setFontDisplay(display)}
												/>
												<span>{formatFontLabel(display)}</span>
											</label>
										))}
									</div>
								</fieldset>
							</div>
						)}

						<ol className={classes.instructions}>
							{method === 'package' && (
								<li className={classes.instructionStep}>
									<div className={classes.instructionBody}>
										<PackageManagerCode
											cmd={`${packageName}@${packageVersion}`}
											exact
										/>
										{developerResources}
									</div>
								</li>
							)}
							<li className={classes.instructionStep}>
								<div className={classes.instructionBody}>
									{!customSetup ? (
										<CopyCodeBlock
											code={standardImport}
											compact
											description={standardImportDescription}
											label={
												method === 'package' ? 'Import' : 'Stylesheet import'
											}
											language={method === 'package' ? 'js' : 'css'}
										/>
									) : fontFaceCSS ? (
										<CopyCodeBlock
											code={fontFaceCSS}
											description={fontFaceExplanation}
											label="Font-face CSS"
											language="css"
											scrollable
										/>
									) : (
										<p role="status">
											No font files match these options. Choose another setting
											or use the standard stylesheet.
										</p>
									)}
									{method === 'cdn' && developerResources}
								</div>
							</li>
							{(!customSetup || fontFaceCSS) && (
								<li className={classes.instructionStep}>
									<div className={classes.instructionBody}>
										<CopyCodeBlock
											code={usageCSS}
											description={usageDescription}
											label="Use the font"
											language="css"
										/>
									</div>
								</li>
							)}
						</ol>
					</div>
				</Tabs.Panel>
			</Tabs>
		</section>
	);
};
