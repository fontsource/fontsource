import { validateStrict } from 'compare-versions';

// Only resolved versions have a package format. Never pass a range or npm tag.
export const hasPackageManifest = (version: string) =>
	Number.parseInt(version, 10) >= 6;

// npm inventories may contain other prereleases, but not build metadata.
export const isPublishedVersion = (version: string) =>
	!version.includes('+') && validateStrict(version);

// Also emitted as the published version pattern in the OpenAPI document.
export const stableVersionPattern = /^\d+\.\d+\.\d+$/;
export const isStableVersion = (version: string) =>
	stableVersionPattern.test(version) && validateStrict(version);

// Local descriptors and sealed releases only support stable versions and numbered RCs.
export const isReleaseVersion = (version: string) =>
	isPublishedVersion(version) &&
	(!version.includes('-') || /^\d+\.\d+\.\d+-rc\.\d+$/.test(version));
