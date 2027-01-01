// These private workspace libraries ship inside the plugin, not as npm
// dependencies. Keep the HTTP client lazy for offline and cached builds.
export { latinCoverage } from '@fontsource-utils/distribution/coverage';
export { forEachConcurrent } from '@fontsource-utils/registry-client/concurrency';
export const registryClient = () => import('@fontsource-utils/registry-client');
