import { parseArgs } from 'node:util';

import { families, migrate, verify } from '../src/artifacts/maintenance.ts';

const { positionals, values } = parseArgs({
	allowPositionals: true,
	options: { apply: { type: 'string' }, 'writers-paused': { type: 'boolean' } },
});
const [action, id] = positionals;
if (positionals.length > 2 || (action !== 'migrate' && action !== 'verify')) {
	throw new Error('Expected migrate|verify [family]');
}
if (
	values.apply !== undefined &&
	(!id || action !== 'migrate' || !values['writers-paused'])
) {
	throw new Error(
		'Apply only a reviewed migration for one family with --writers-paused',
	);
}
let manifests = 0;
for await (const family of id ? [id] : families()) {
	const report =
		action === 'verify'
			? await verify(family)
			: await migrate(family, values.apply);
	console.log(JSON.stringify(report));
	manifests += report.manifests;
}
if (!manifests) {
	throw new Error('No prepared manifests found');
}
