import { access, mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

// Check before loading sources; don't create the staging directory until they're ready.
export async function newOutputPath(out: string) {
	const output = resolve(out);
	try {
		await access(output);
		throw new Error(`Output already exists: ${output}`);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
			throw error;
		}
	}
	return output;
}

export async function stage(output: string, prefix: string) {
	await mkdir(dirname(output), { recursive: true });
	const temporary = await mkdtemp(join(dirname(output), prefix));
	return {
		temporary,
		commit: () => rename(temporary, output),
		cleanup: () => rm(temporary, { recursive: true, force: true }),
	};
}
