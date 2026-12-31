import { cp, readdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

interface Release {
	repository: string;
	fonts: Record<
		string,
		{
			tag: string;
			acceptedRevision?: string;
			originals: Record<string, string>;
		}
	>;
}

interface Inventory {
	added: string[];
	removed: string[];
}

// Neither upstream tags nor errors are trusted Markdown. Keep full diagnostics in the log.
function label(value: string) {
	return value.replace(/[^a-zA-Z0-9._/+:-]/g, '?').slice(0, 80);
}

function releaseLink(
	repository: string,
	{ tag, acceptedRevision }: Release['fonts'][string],
) {
	const ref = encodeURIComponent(tag)
		.replaceAll('(', '%28')
		.replaceAll(')', '%29');
	const base = `https://github.com/${repository}/releases/tag`;
	const link = `[\`${label(tag)}\`](${base}/${ref})`;
	if (!acceptedRevision) {
		return link;
	}
	return `${link} (accepted [\`${label(acceptedRevision.slice(0, 8))}\`](https://github.com/${repository}/commit/${encodeURIComponent(acceptedRevision)}))`;
}

export class RecipeReport {
	private readonly updates: string[] = [];
	private readonly failures: string[] = [];
	private readonly changes: string[] = [];
	private readonly families = new Set<string>();

	private readonly directory: string;

	constructor(directory: string) {
		this.directory = directory;
	}

	private async copy(source: string, path: string) {
		await cp(join(source, path), join(this.directory, 'updates', path), {
			recursive: true,
			force: false,
			errorOnExist: true,
		});
	}

	async add(
		key: string,
		source: string,
		accepted: Release,
		proposed: Release,
		inventory: Inventory,
	) {
		const families = (await readdir(join(source, 'sources'))).sort();
		const current = new Set<string>();
		const next = new Set<string>();
		for (const family of families) {
			if (this.families.has(family)) {
				throw new Error(`Duplicate update for ${family}`);
			}
			this.families.add(family);
			const before = accepted.fonts[family];
			const after = proposed.fonts[family];
			current.add(releaseLink(accepted.repository, before));
			next.add(releaseLink(proposed.repository, after));
			for (const path of Object.keys(after.originals)) {
				if (!Object.hasOwn(before.originals, path)) {
					this.changes.push(`- \`${family}\` added \`${label(path)}\``);
				}
			}
			for (const path of Object.keys(before.originals)) {
				if (!Object.hasOwn(after.originals, path)) {
					this.changes.push(`- \`${family}\` removed \`${label(path)}\``);
				}
			}
			await this.copy(source, join('sources', family));
		}
		for (const kind of ['added', 'removed'] as const) {
			const paths = inventory[kind];
			if (!paths.length) {
				continue;
			}
			const sample = paths
				.slice(0, 10)
				.map((path) => `\`${label(path)}\``)
				.join(', ');
			this.changes.push(
				`- \`${key}\` upstream ${kind} ${paths.length}: ${sample}${paths.length > 10 ? ', …' : ''}`,
			);
		}
		await this.copy(source, join('recipes', `${key}.lock`));
		this.updates.push(
			`| ${key} | ${[...current].join(', ')} | ${[...next].join(', ')} | ${families.join(', ')} |`,
		);
	}

	fail(key: string, error: unknown) {
		const message =
			error instanceof Error ? error.message.split('\n')[0] : 'Check failed';
		// Strip runner paths and suppress subprocess commands and their arguments.
		const reason = message.startsWith('Command failed')
			? 'Family verification failed'
			: message
					.replaceAll(`${process.cwd()}/`, '')
					.replace(/[^a-zA-Z0-9 ._/:,+=-]/g, '?')
					.slice(0, 160);
		this.failures.push(`- \`${label(key)}\`: \`${reason}\``);
	}

	async finish(total: number, unchanged = 0) {
		const lines = [
			`Checked ${total} recipes. ${this.updates.length} updates available, ${this.failures.length} failed.`,
		];
		if (unchanged) {
			lines.push(
				'',
				`Skipped replay for ${unchanged} recipes with unchanged GitHub release metadata.`,
			);
		}
		if (this.updates.length) {
			lines.push(
				'',
				'| Recipe | Current | Proposed | Families |',
				'| --- | --- | --- | --- |',
				...this.updates,
			);
		}
		if (this.changes.length) {
			lines.push('', '### Font file changes', '', ...this.changes);
		}
		if (this.failures.length) {
			lines.push('', '### Failed checks (not included)', '', ...this.failures);
		}
		// The workflow uses report.md as the completion signal, even on partial failure.
		const temp = join(this.directory, 'report.tmp');
		await writeFile(temp, `${lines.join('\n')}\n`);
		await rename(temp, join(this.directory, 'report.md'));
	}
}
