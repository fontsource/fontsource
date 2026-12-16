import { planArtifacts } from '../src/plan-web-artifacts.ts';

const [revision, ...ids] = process.argv.slice(2);
if (!revision) {
	throw new Error('Specify a pinned revision');
}
console.log(JSON.stringify(await planArtifacts(revision, ids)));
