import { execFile } from 'node:child_process';
import { mkdtempDisposable, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { decodeDesktopFont, type FontContext } from '@fontsource-utils/core';
import { Sha256Schema } from '@fontsource-utils/formats/views';
import { readJson } from '@fontsource-utils/registry/data';
import { z } from 'zod';

import type { Sheet } from './data.ts';

export const probe = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const glyphs = z.array(
	z.object({ g: z.number(), ax: z.number(), h: z.number(), yb: z.number() }),
);

const run = promisify(execFile);

// Each catalog worker measures one file at a time. While HarfBuzz runs,
// the other workers can continue verifying and reading their artifacts.
async function measure(context: FontContext, bytes: Uint8Array) {
	// Ubuntu 24.04's hb-shape cannot load WOFF2 via --face-loader=ft.
	const font = await decodeDesktopFont(context, bytes);
	await using dir = await mkdtempDisposable(
		join(tmpdir(), 'fontsource-pairing-'),
	);
	const file = join(dir.path, `font.${font.extension}`);
	await writeFile(file, font.bytes);
	const { stdout } = await run(
		'hb-shape',
		[
			'--font-size=1000',
			'--output-format=json',
			'--show-extents',
			'--no-glyph-names',
			'--features=-kern,-liga,-calt,-clig',
			file,
			probe,
		],
		{
			timeout: 5000,
			encoding: 'utf8',
			env: { PATH: process.env.PATH },
		},
	);
	const rows = glyphs.parse(JSON.parse(stdout));
	if (rows.length !== probe.length || rows.some((g) => !g.g)) {
		return;
	}
	// Small caps can have a normal x-height but lack both ascenders and
	// descenders. Use odd-sized groups so a single stylized glyph can't decide.
	const median = (
		letters: string,
		edge: (glyph: (typeof rows)[number]) => number,
	) =>
		Array.from(letters, (c) => edge(rows[probe.indexOf(c)])).sort(
			(a, b) => a - b,
		)[Math.floor(letters.length / 2)];
	const top = (g: (typeof rows)[number]) => g.yb;
	const bottom = (g: (typeof rows)[number]) => g.yb + g.h;
	const short = 'acemnorsuvwxz';
	const rise = median('bdhkl', top) - median(short, top);
	const drop = median(short, bottom) - median('gjpqy', bottom);
	return {
		flatLatin:
			Math.max(rise, drop) < 0.08 * median('HEILTVX', top) || undefined,
		advances: rows.map((g) => g.ax),
		x: Math.abs(rows[probe.indexOf('x')].h),
		cap: Math.abs(rows[probe.indexOf('H')].h),
	};
}

const metrics = z
	.object({
		advances: z.array(z.number()).length(probe.length),
		x: z.number().nonnegative(),
		cap: z.number().nonnegative(),
		flatLatin: z.boolean().optional(),
	})
	.nullable();

export type Measure = (
	bytes: Uint8Array,
	digest: string,
) => Promise<Sheet['metrics']>;

// The workflow scopes this file to the probe source and native toolchain.
// Only measurements of already verified bytes are reusable, never package pins.
export async function measurements(context: FontContext, path?: string) {
	const previous = path
		? await readJson(path).catch((error: NodeJS.ErrnoException) => {
				if (error.code === 'ENOENT' || error instanceof SyntaxError) {
					return {};
				}
				throw error;
			})
		: {};
	const restored =
		z.record(Sha256Schema, metrics).safeParse(previous).data ?? {};
	const current: Record<string, z.infer<typeof metrics>> = {};
	const lookup: Measure = async (bytes, digest) => {
		if (!Object.hasOwn(current, digest)) {
			current[digest] = Object.hasOwn(restored, digest)
				? restored[digest]
				: ((await measure(context, bytes)) ?? null);
		}
		return current[digest] ?? undefined;
	};
	return {
		measure: lookup,
		async save() {
			if (path) {
				await writeFile(path, JSON.stringify(current));
			}
		},
	};
}
