import {
	buildFont,
	decodeDesktopFont,
	UnicodeSet,
	withFontContext,
} from '@fontsource-utils/core';
import { readSfntTables } from '@fontsource-utils/core/inspection';
import {
	loadStaticFontFixture,
	loadVariableFontFixture,
} from '@fontsource-utils/font-fixtures';
import { expect, it } from 'vitest';

import revisions from './repair-sources.json' with { type: 'json' };
import { prepareTarget } from './source-repairs.ts';

it('corrects only the unreachable end of the known weight curve', () => {
	const source = Buffer.from(loadVariableFontFixture());
	const avar = readSfntTables(source).records.get('avar');
	expect.assert(avar);
	const start = avar.offset + 8;
	// Turkelton Two's ten F2DOT14 mappings end in +1 → -0.0439453125.
	const curve =
		'000ac000c000c7eec000cff1c8cbd7f3cfd3dff6d89ee7f8e276effbed03f7fdf78f000000004000';
	source.write(`${curve}fd30`, start, 'hex');
	const target = {
		type: 'variable' as const,
		source,
		style: 'normal' as const,
		axisKey: 'wght' as const,
		axes: {},
	};
	const repaired = prepareTarget(
		'turkelton-two',
		revisions['turkelton-two'][0],
		target,
	);
	expect(
		Buffer.from(repaired.source.subarray(start, start + 42)).toString('hex'),
	).toBe(`${curve}4000`);
	expect(source.readInt16BE(start + 40)).toBe(-720);
	expect(prepareTarget('turkelton-two', 'updated', target).source).toBe(source);
});

it('keeps pair adjustments when HarfBuzz renumbers the glyphs', async () => {
	const source = Buffer.from(loadStaticFontFixture());
	// Abel has real format-0 pairs. Reuse the optional gasp directory slot
	// for an empty GPOS like the Light sources, keeping tag order.
	const gasp = readSfntTables(source).records.get('gasp');
	expect.assert(gasp);
	source.copyWithin(28, 12, gasp.recordOffset);
	source.write('GPOS', 12);
	source.writeUInt32BE(56, 24);
	const target = prepareTarget(
		'open-sans-condensed',
		revisions['open-sans-condensed'][0],
		{
			type: 'static',
			weight: 300,
			style: 'normal',
			source,
		},
	);
	await withFontContext(async (ctx) => {
		const { fonts } = await buildFont(ctx, {
			family: 'Light',
			characters: [{ subset: 'latin', codepoints: new UnicodeSet('ATVo') }],
			targets: [target],
		});
		const font = Buffer.from(
			(await decodeDesktopFont(ctx, fonts[0].content)).bytes,
		);
		const gpos = readSfntTables(font).records.get('GPOS');
		expect.assert(gpos);
		const list = gpos.offset + font.readUInt16BE(gpos.offset + 8);
		const lookup = list + font.readUInt16BE(list + 2);
		const pairs = lookup + font.readUInt16BE(lookup + 6);
		const first = pairs + font.readUInt16BE(pairs + 10);
		// A (1) now kerns with T (2) and V (3), in that order.
		expect(
			Array.from({ length: 5 }, (_, i) => font.readInt16BE(first + i * 2)),
		).toEqual([2, 2, -61, 3, -41]);
	});
});
