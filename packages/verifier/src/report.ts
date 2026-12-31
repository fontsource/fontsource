import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { z } from 'zod';

const resultSchema = z.object({
	id: z.string(),
	probe: z.strictObject({
		platform: z.string(),
		browsers: z.array(z.string()),
		revision: z.string(),
		text: z.string(),
		group: z.string(),
		variable: z.boolean(),
	}),
	problems: z.array(z.string()),
	renders: z.array(
		z.object({ browser: z.string(), error: z.string().optional() }),
	),
});
const filesSchema = z.record(z.string(), z.record(z.string(), z.string()));
export type Result = z.infer<typeof resultSchema>;
type Files = z.infer<typeof filesSchema>;

interface Finding {
	message: string;
	browser?: string;
}

function group(findings: Finding[]) {
	const messages: string[] = [];
	for (const [message, items] of Map.groupBy(findings, (f) => f.message)) {
		const browsers = items.map((f) => f.browser).filter(Boolean);
		messages.push(
			browsers.length ? `${message} (${browsers.join(', ')})` : message,
		);
	}
	return messages.sort();
}

export function compare(current: Result[], previous?: Result[]) {
	const added: Finding[] = [];
	const existing: Finding[] = [];
	const resolved: Finding[] = [];
	for (const { id, probe, problems, renders } of current) {
		const old = previous?.find((row) => row.id === id);
		if (previous && !old) {
			throw new Error(`Incomplete baseline for ${id}`);
		}
		if (old && !isDeepStrictEqual(old.probe, probe)) {
			throw new Error(`Incompatible baseline for ${id}`);
		}
		const classify = (now: string[], then: string[] = [], browser?: string) => {
			const before = new Set(then);
			for (const issue of now) {
				const bucket = before.delete(issue) ? existing : added;
				bucket.push({ message: `${id}: ${issue}`, browser });
			}
			for (const issue of before) {
				resolved.push({ message: `${id}: ${issue}`, browser });
			}
		};
		// A failed build cannot resolve earlier sanitizer or browser findings.
		const buildFailed = !renders.length && old?.renders.length;
		classify(problems, buildFailed ? [] : old?.problems);
		for (const { browser, error } of renders) {
			const prior = old?.renders.find((r) => r.browser === browser);
			if (old && !prior) {
				throw new Error(`Incomplete baseline for ${id}`);
			}
			classify(
				error ? [error] : [],
				prior?.error ? [prior.error] : [],
				browser,
			);
		}
	}
	return {
		added: group(added),
		existing: group(existing),
		resolved: group(resolved),
	};
}

export async function report(
	out: string,
	results: Result[],
	files: Files,
	baseline?: string,
) {
	results.sort((a, b) => a.id.localeCompare(b.id));
	const changes: string[] = [];

	const comparison = compare(
		results,
		baseline
			? z
					.array(resultSchema)
					.parse(
						JSON.parse(await readFile(join(baseline, 'results.json'), 'utf8')),
					)
			: undefined,
	);
	if (baseline) {
		const previous = filesSchema.parse(
			JSON.parse(await readFile(join(baseline, 'files.json'), 'utf8')),
		);
		for (const [id, current] of Object.entries(files)) {
			if (!previous[id]) {
				throw new Error(`Missing baseline files for ${id}`);
			}
			for (const file of Object.keys({ ...previous[id], ...current })) {
				if (current[file] !== previous[id][file]) {
					changes.push(`${id}/${file}`);
				}
			}
		}
	}
	changes.sort();
	const messages = baseline
		? Object.entries(comparison).flatMap(([kind, items]) =>
				items.map((item) => `${kind}: ${item}`),
			)
		: comparison.added;
	const figures = results.map(
		({ id, renders }) =>
			`<h2>${id}</h2><div>${renders.map(({ browser }) => `<figure><figcaption>${browser}</figcaption><img width="540" src="${id}-${browser}.png" alt="No capture"></figure>`).join('')}</div>`,
	);
	const path = join(out, 'index.html');
	await writeFile(join(out, 'files.json'), JSON.stringify(files, null, 2));
	await writeFile(join(out, 'results.json'), JSON.stringify(results, null, 2));
	await writeFile(
		path,
		`<!doctype html><meta charset=utf-8><title>Font verification</title>
	<style>body{font:16px system-ui;margin:2rem}div{display:flex}figure{margin:0;min-width:0}img{max-width:100%}figcaption{font-weight:bold}pre{white-space:pre-wrap}</style>
	<h1>Font verification</h1>Each image: bundled package, original font, system fallback (top to bottom).
	<pre>${[...messages, ...changes].join('\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</pre>${figures.join('')}`,
	);
	return {
		messages,
		summary: {
			families: results.length,
			...(baseline ? { comparison } : { failures: comparison.added }),
			changes,
			report: path,
		},
		failed: comparison.added.length + comparison.existing.length > 0,
	};
}
