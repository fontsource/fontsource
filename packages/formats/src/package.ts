export { packageName } from './package-name.ts';

// Static first: the first available artifact pins the revision for both scopes.
export const packageKinds = ['static', 'variable'] as const;
export type PackageKind = (typeof packageKinds)[number];
