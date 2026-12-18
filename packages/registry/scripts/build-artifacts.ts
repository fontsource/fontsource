import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

import { buildArtifacts, buildStats } from '../src/build-artifacts.ts';

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		inputs: { type: 'string' },
		out: { type: 'string' },
		revision: { type: 'string' },
		repair: { type: 'boolean' },
		stage: { type: 'string' },
		base: { type: 'string' },
	},
});
const { revision, stage, base, repair, inputs, out } = values;
if (repair && revision && !stage && !base && !inputs && !out) {
	await buildArtifacts(positionals, { revision, repair });
} else if (stage && revision && !repair && !inputs && !out) {
	const { uploads } = await import('../src/r2.ts');
	const stats = buildStats();
	try {
		await buildArtifacts(positionals, { revision, stage, base }, stats);
	} finally {
		if (process.env.GITHUB_STEP_SUMMARY) {
			await writeFile(
				`${stage}.stats`,
				JSON.stringify({ ...stats, ...uploads }),
			).catch(console.warn);
		}
	}
} else if (inputs && out && !repair && !stage && !base) {
	await buildArtifacts(positionals, { revision, inputs, out });
} else {
	throw new Error(
		'Specify --inputs and --out, --revision and --stage [--base], or --revision and --repair',
	);
}
