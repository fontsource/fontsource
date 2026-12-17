import { readFile } from 'node:fs/promises';

import { withFontContext } from '@fontsource-utils/core';
import { inspectFont, summarizeFont } from '@fontsource-utils/core/inspection';

export async function inspect(path: string) {
	return withFontContext(async (ctx) => {
		const font = await inspectFont(ctx, new Uint8Array(await readFile(path)));
		return {
			family: font.familyName,
			subfamily: font.subfamilyName,
			variable: font.axes.length > 0,
			...summarizeFont(font),
		};
	});
}

export function formatInspection(font: Awaited<ReturnType<typeof inspect>>) {
	const weight =
		typeof font.weight === 'number'
			? font.weight
			: `${font.weight.min}–${font.weight.max}`;
	return [
		`${font.family} ${font.subfamily}`,
		'',
		`  Weight    ${weight}`,
		`  Style     ${font.style}`,
		`  Glyphs    ${font.glyphs}`,
		`  Variable  ${font.variable ? font.axes.map((axis) => axis.tag).join(', ') : 'No'}`,
		`  Version   ${font.fontVersion ?? 'Unknown'}`,
	]
		.map((line) => line.replaceAll(/\p{Cc}/gu, '�'))
		.join('\n');
}
