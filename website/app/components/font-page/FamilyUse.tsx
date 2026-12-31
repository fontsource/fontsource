import type { FontStyle } from '@fontsource-utils/core/css';
import { Tabs, VisuallyHidden } from '@mantine/core';
import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import invariant from 'tiny-invariant';

import { CarbonAd } from '@/components/CarbonAd';
import { CopyCodeBlock } from '@/components/code/CopyCodeBlock';
import { PackageManagerCode } from '@/components/code/PackageManagerCode';
import { IconDownload, IconExternal } from '@/components/icons';
import { RequiredOptionGroup } from '@/design-system/controls/OptionGroup';
import { SegmentedField } from '@/design-system/controls/SegmentedField';
import { TaskTabs } from '@/design-system/patterns/TaskTabs';
import { useNavigationChoice } from '@/hooks/useNavigationChoice';
import { fontPackageName, packageStylesheet } from '@/utils/cdn';
import { publishedDownloadQuery } from '@/utils/download';
import {
	displayDescriptions,
	type FontDisplay,
	fontDisplays,
} from '@/utils/font-display';
import {
	fontWeightNames,
	formatFontLabel,
	getAxisLabel,
	getDesktopFileSummary,
} from '@/utils/font-labels';
import type { FontPackage } from '@/utils/font-package';
import { getFontDisplayName } from '@/utils/font-summary';
import type { RegistryFamily } from '@/utils/registry';
import { familyNavigation } from './FamilyPageShell';
import classes from './FamilyUse.module.css';
import { buildFamilyUseCSS } from './family-use-css';
import { resolveInstallation } from './installation';
import { SubsetAction } from './SubsetAction';

interface FamilyUseProps {
	packages: { static?: FontPackage; variable?: FontPackage };
	registry: RegistryFamily;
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

// resolveInstallation orders and filters the selection against the current face.
const toggleRequiredValue = <T,>(selected: T[], value: T) => {
	if (!selected.includes(value)) {
		return [...selected, value];
	}
	return selected.length === 1
		? selected
		: selected.filter((item) => item !== value);
};

const getWeightLabel = (weight: number) =>
	fontWeightNames[weight]
		? `${weight} ${fontWeightNames[weight]}`
		: String(weight);

export const FamilyUse = (props: FamilyUseProps) => (
	<Installation
		{...props}
		sponsor={
			<CarbonAd layout="horizontal" slotClassName={classes.headingSponsor} />
		}
	/>
);

export const Installation = ({
	packages,
	registry,
	sponsor,
}: FamilyUseProps & { sponsor?: React.ReactNode }) => {
	const location = useLocation();
	const { searchParams, setNavigationChoice } = useNavigationChoice(
		navigationDefaults,
		{ state: location.state, flushSync: true },
	);
	const [format, setFormat] = useState<FamilyFormat>(
		packages.variable ? 'variable' : 'static',
	);
	const selectedPackage = packages[format];
	const isVariable = format === 'variable';
	invariant(selectedPackage, 'Selected package is unavailable');
	const { manifest, metadata, version: packageVersion } = selectedPackage;
	const customSetup = searchParams.get('setup') === 'custom';
	const path: AcquisitionPath =
		searchParams.get('tab') === 'web' ? 'web' : 'download';
	const method: Method =
		searchParams.get('method') === 'cdn' ? 'cdn' : 'package';

	const [selectedStyles, setSelectedStyles] = useState<FontStyle[]>([]);
	const [selectedWeights, setSelectedWeights] = useState<number[]>([]);
	const [axisOverride, setAxis] = useState<string>();
	const [fontDisplay, setFontDisplay] = useState<FontDisplay>('swap');
	const {
		availableAxes,
		availableStyles,
		availableWeights,
		styles,
		weights,
		singleStyle,
		selectedAxis,
		isDefaultSetup,
		primaryStyle,
		primaryWeight,
		minWeight,
		variableWeightRange,
		usageCSS,
	} = resolveInstallation(selectedPackage, {
		isVariable,
		customSetup,
		selectedStyles,
		selectedWeights,
		axisOverride,
		fontDisplay,
	});
	const packageName = fontPackageName(metadata.id, isVariable);
	const downloadQuery = publishedDownloadQuery({
		static: packages.static?.version,
		variable: packages.variable?.version,
	});
	const npmPackageUrl = `https://www.npmjs.com/package/${packageName}`;
	const jsDelivrPackagePageUrl = `https://www.jsdelivr.com/package/npm/${packageName}`;
	const fontFaceCSS = customSetup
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
			: `@import url('${packageStylesheet(packageName, packageVersion)}');`;
	const usageDescription = isVariable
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
			<code>unicode-range</code>
		</a>
	);
	const standardImportDescription = (
		<>
			{method === 'package' ? packageImportLead : 'Add this to your CSS.'}
			{isVariable &&
				(variableWeightRange
					? ` The stylesheet covers weights ${variableWeightRange}.`
					: ` The stylesheet uses weight ${minWeight}.`)}{' '}
			The browser uses {unicodeRangeLink} to download the font files needed for
			the text on the page.
		</>
	);
	const fontFaceExplanation =
		method === 'package'
			? 'Add these rules to your stylesheet. Your bundler resolves the local font files.'
			: 'Add these rules to your stylesheet.';
	const setup = (
		<div className={classes.webPanel}>
			<div className={classes.deliveryHeader}>
				<fieldset className={classes.controlGroup}>
					<legend className={classes.controlLabel}>Delivery</legend>
					<SegmentedField<Method>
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
						<SegmentedField<FamilyFormat>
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
				<fieldset className={classes.controlGroup}>
					<legend className={classes.controlLabel}>CSS output</legend>
					<SegmentedField<'simple' | 'custom'>
						fullWidth
						value={customSetup ? 'custom' : 'simple'}
						data={[
							{ label: 'Standard', value: 'simple' },
							{ label: 'Custom CSS', value: 'custom' },
						]}
						onChange={(value) => setNavigationChoice('setup', value)}
					/>
				</fieldset>

				<p className={classes.deliveryNote}>
					{method === 'package'
						? customSetup
							? 'Install the package, then generate @font-face rules for the styles you need.'
							: 'Install the package and import its stylesheet to self-host the fonts.'
						: customSetup
							? 'Generate @font-face rules with version-pinned URLs from jsDelivr.'
							: 'Load the standard stylesheet from jsDelivr. No package manager or build step required.'}
				</p>
			</div>

			{customSetup && (
				<div className={classes.configuration}>
					<div className={classes.configurationHeading}>
						<strong>Custom font setup</strong>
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
									? 'The available weights vary by style. Choose one style.'
									: 'Select one or more styles.'
							}
							single={singleStyle}
							id={`${metadata.id}-style`}
							legend="Styles"
							onChange={(style) =>
								setSelectedStyles(
									singleStyle ? [style] : toggleRequiredValue(styles, style),
								)
							}
							options={availableStyles}
							selected={styles}
							toLabel={formatFontLabel}
						/>
					)}

					{!isVariable && availableWeights.length > 1 && (
						<RequiredOptionGroup
							id={`${metadata.id}-weight`}
							legend="Weights"
							description="Select one or more weights."
							onChange={(weight) =>
								setSelectedWeights(toggleRequiredValue(weights, weight))
							}
							options={availableWeights}
							selected={weights}
							toLabel={getWeightLabel}
						/>
					)}

					{isVariable && availableAxes.length > 1 && (
						<RequiredOptionGroup
							description="Each option includes a different set of variable axes."
							single
							id={`${metadata.id}-active-axis`}
							legend="Variable axes"
							onChange={setAxis}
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

					<RequiredOptionGroup
						single
						id={`${metadata.id}-font-display`}
						legend="Font display"
						description={displayDescriptions[fontDisplay]}
						options={fontDisplays}
						selected={[fontDisplay]}
						toLabel={formatFontLabel}
						onChange={setFontDisplay}
					/>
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
								label={method === 'package' ? 'Import' : 'Stylesheet import'}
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
								No font files match these options. Choose another setting or use
								the standard stylesheet.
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
	);
	return (
		<section className={classes.page} aria-labelledby="use-heading">
			<div className={classes.heading}>
				<h2 id="use-heading">
					Download {getFontDisplayName(metadata, registry)}
				</h2>
				{sponsor}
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
				<TaskTabs
					label="Font output"
					files="download"
					setup="web"
					descriptions
				/>

				<Tabs.Panel className={classes.taskPanel} value="download">
					<div className={classes.downloadPanel}>
						<div className={classes.downloadDetails}>
							<h3>Complete family</h3>
							<p>
								The ZIP includes {getDesktopFileSummary(registry.sources)} and
								the license in <code>desktop/</code>, plus web fonts and CSS in{' '}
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
									<IconDownload aria-hidden height={18} stroke="currentColor" />
									Download ZIP
									<VisuallyHidden> (opens in a new tab)</VisuallyHidden>
								</a>
							) : (
								<p>The family ZIP is currently unavailable.</p>
							)}
							<Link
								className={classes.licenseLink}
								state={familyNavigation(location, false)}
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
									Pick the characters you need, then download the WOFF2 file and
									CSS.
								</p>
							</div>
							<SubsetAction registry={registry} />
						</div>
					)}
				</Tabs.Panel>

				<Tabs.Panel className={classes.taskPanel} value="web">
					{setup}
				</Tabs.Panel>
			</Tabs>
		</section>
	);
};
