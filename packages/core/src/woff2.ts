import { type CompressOptions, WoffCompressionContext } from '@glypht/core';

const MAX_COMPRESSION_RATIO = 100;
const RETRY_LEVELS = [7, 4, 0];

// libwoff2 rejects a Brotli stream that expands beyond 100× the file size.
// It counts transformed table bytes, not the reconstructed totalSfntSize.
// Read only the directory of our encoder's single-font output (WOFF2 §4.1).
function transformedSize(bytes: Uint8Array) {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const tables = view.getUint16(12);
	let offset = 48;
	function readBase128() {
		let value = 0;
		let byte: number;
		do {
			byte = view.getUint8(offset++);
			value = value * 128 + (byte & 0x7f);
		} while (byte & 0x80);
		return value;
	}

	let size = 0;
	for (let i = 0; i < tables; i++) {
		const flags = view.getUint8(offset++);
		const tag = flags & 0x3f;
		if (tag === 63) {
			offset += 4; // Explicit four-byte tag.
		}
		// Transform version zero means transformed only for glyf and loca.
		const version = flags >> 6;
		const transformed =
			tag === 10 || tag === 11 ? version === 0 : version !== 0;
		const original = readBase128();
		size += transformed ? readBase128() : original;
	}
	return size;
}

// All webfont exports, including Glypht's own subset builds, use this context.
export class WebFontCompression extends WoffCompressionContext {
	override async compressFromTTF(font: Uint8Array, options: CompressOptions) {
		if (options.algorithm !== 'woff2') {
			return super.compressFromTTF(font, options);
		}

		// A transfer detaches the caller's buffer on the first attempt.
		const source = options.transfer ? new Uint8Array(font) : font;
		const original = await super.compressFromTTF(font, options);
		// Changing Brotli quality leaves the transformed table sizes unchanged.
		const minimumLength = transformedSize(original) / MAX_COMPRESSION_RATIO;
		if (original.length >= minimumLength) {
			return original;
		}
		for (const level of RETRY_LEVELS) {
			if (level >= (options.level ?? 11)) {
				continue;
			}
			const retry = await super.compressFromTTF(source, {
				algorithm: 'woff2',
				level,
			});
			if (retry.length >= minimumLength) {
				return retry;
			}
		}
		throw new Error('WOFF2 exceeds the decoder compression ratio limit');
	}
}
