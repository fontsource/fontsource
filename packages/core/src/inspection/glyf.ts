import { type Tables, tableRange } from '../inspection';

export type Outline = 'empty' | 'ink' | 'unknown';

// A nonempty glyf table may contain only color layers. Inspect the base
// glyphs themselves, in the same glyph ID space as the paint records.
export function outlineReader({ data, records }: Tables) {
	const head = records.get('head');
	const loca = records.get('loca');
	const glyf = records.get('glyf');
	// VARC can supply components that aren't in glyf.
	if (!head || !loca || !glyf || records.has('VARC')) {
		return;
	}
	const long = data.getInt16(tableRange(head, 50, 2, 'head'));
	if (long !== 0 && long !== 1) {
		return;
	}
	const offset = (id: number) =>
		long
			? data.getUint32(tableRange(loca, id * 4, 4, 'loca'))
			: data.getUint16(tableRange(loca, id * 2, 2, 'loca')) * 2;
	return (id: number): Outline => {
		const start = offset(id);
		const length = offset(id + 1) - start;
		if (!length) {
			return 'empty';
		}
		const glyph = tableRange(glyf, start, length, 'glyf');
		if (length < 10) {
			throw new Error('Invalid glyph header');
		}
		const contours = data.getInt16(glyph);
		if (contours === 0) {
			return 'empty';
		}
		if (
			data.getInt16(glyph + 2) < data.getInt16(glyph + 6) &&
			data.getInt16(glyph + 4) < data.getInt16(glyph + 8)
		) {
			return 'ink';
		}
		// Some spaces wrap a single glyph with no data. Don't walk arbitrary
		// composites: zero-area contours can open up at other axis settings.
		const moreComponents = 0x0020;
		if (
			contours === -1 &&
			length >= 16 &&
			!(data.getUint16(glyph + 10) & moreComponents)
		) {
			const component = data.getUint16(glyph + 12);
			if ((component + 2) * (long ? 4 : 2) > loca.length) {
				return 'unknown';
			}
			const from = offset(component);
			if (from <= glyf.length && from === offset(component + 1)) {
				return 'empty';
			}
		}
		return 'unknown';
	};
}
