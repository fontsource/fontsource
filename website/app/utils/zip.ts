import { Zip, ZipPassThrough } from 'fflate';

/** Collect stored ZIP entries as Blob parts without concatenating the whole archive. */
export function createZip(mtime?: Date) {
	const parts: BlobPart[] = [];
	const zip = new Zip((error, chunk) => {
		if (error) {
			throw error;
		}
		parts.push(chunk as BlobPart);
	});
	return {
		add(path: string, bytes: Uint8Array) {
			const file = new ZipPassThrough(path);
			file.mtime = mtime;
			zip.add(file);
			file.push(bytes, true);
		},
		finish() {
			zip.end();
			return new Blob(parts, { type: 'application/zip' });
		},
	};
}
