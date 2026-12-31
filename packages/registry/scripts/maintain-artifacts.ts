import { parseArgs } from 'node:util';

import {
	families,
	migrate,
	prune,
	recordCutover,
	verify,
} from '../src/artifacts/maintenance.ts';

const { positionals, values } = parseArgs({
	allowPositionals: true,
	options: {
		apply: { type: 'string' },
		'writers-paused': { type: 'boolean' },
		'record-cutover': { type: 'boolean' },
	},
});
const [action, id] = positionals;
if (
	positionals.length > 2 ||
	(action !== 'migrate' && action !== 'verify' && action !== 'prune')
) {
	throw new Error('Expected migrate|verify|prune [family]');
}
if (
	values.apply !== undefined &&
	(!id || action === 'verify' || !values['writers-paused'])
) {
	throw new Error(
		'Apply only a reviewed plan for one family with --writers-paused',
	);
}
if (
	values['record-cutover'] &&
	(action !== 'verify' || id || !values['writers-paused'])
) {
	throw new Error(
		'Record cutover only after a full verification with --writers-paused',
	);
}
let manifests = 0;
for await (const family of id ? [id] : families()) {
	const report =
		action === 'verify'
			? await verify(family)
			: await (action === 'migrate' ? migrate : prune)(family, values.apply);
	console.log(JSON.stringify(report));
	manifests += report.manifests;
}
if (!manifests) {
	throw new Error('No prepared manifests found');
}
if (values['record-cutover']) {
	await recordCutover();
}
