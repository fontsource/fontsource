import { cp, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { ReleaseUpdate } from '@fontsource-utils/recipes';

// Neither upstream tags nor errors are trusted Markdown. Keep full diagnostics in the log.
function label(value: string) {
	return value.replace(/[^a-zA-Z0-9._/+:-]/g, '?').slice(0, 80);
}

function releaseLink(
	repository: string,
	pin: ReleaseUpdate['accepted']['fonts'][string],
) {
	const { tag } = pin;
	const acceptedRevision =
		'acceptedRevision' in pin ? pin.acceptedRevision : undefined;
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
	private readonly summary: {
		key: string;
		name: string;
		from: string;
		to: string;
		added: number;
		removed: number;
		modified: number;
	}[] = [];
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

	readonly add = async ({
		key,
		directory,
		accepted,
		proposed,
		families,
		inventory,
	}: ReleaseUpdate) => {
		const current = new Set<string>();
		const next = new Set<string>();
		for (const { id: family, name, changed } of families) {
			if (this.families.has(family)) {
				throw new Error(`Duplicate update for ${family}`);
			}
			this.families.add(family);
			const before = accepted.fonts[family];
			const after = proposed.fonts[family];
			const row = {
				key,
				name,
				from: releaseLink(accepted.repository, before),
				to: releaseLink(proposed.repository, after),
				added: 0,
				removed: 0,
				modified: changed.filter(
					(path) =>
						Object.hasOwn(before.originals, path) &&
						Object.hasOwn(after.originals, path),
				).length,
			};
			this.summary.push(row);
			current.add(row.from);
			next.add(row.to);
			for (const path of Object.keys(after.originals)) {
				if (!Object.hasOwn(before.originals, path)) {
					row.added++;
					this.changes.push(`- \`${family}\` added \`${label(path)}\``);
				}
			}
			for (const path of Object.keys(before.originals)) {
				if (!Object.hasOwn(after.originals, path)) {
					row.removed++;
					this.changes.push(`- \`${family}\` removed \`${label(path)}\``);
				}
			}
			await this.copy(directory, join('sources', family));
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
		await this.copy(directory, join('recipes', `${key}.lock`));
		this.updates.push(
			`| ${key} | ${[...current].join(', ')} | ${[...next].join(', ')} | ${families.map(({ id }) => id).join(', ')} |`,
		);
	};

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

	async finish({
		keys,
		unchanged,
		failed,
	}: {
		keys: string[];
		unchanged: number;
		failed: string[];
	}) {
		const lines = [
			`Checked ${keys.length} recipes. ${this.updates.length} updates available, ${failed.length} failed.`,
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
		await writeFile(
			join(this.directory, 'review.json'),
			JSON.stringify({ keys, updates: this.summary, failed }),
		);
		const temp = join(this.directory, 'report.tmp');
		await writeFile(temp, `${lines.join('\n')}\n`);
		await rename(temp, join(this.directory, 'report.md'));
	}
}
