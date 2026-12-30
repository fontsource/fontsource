import { loadFontFixture } from '@fontsource-utils/font-fixtures';
import { http, server } from '@fontsource-utils/testing/http';
import { serveTarball } from '@fontsource-utils/testing/npm';
import { gzipSync, unzipSync } from 'fflate';
import { packTar } from 'modern-tar';
import { describe, expect, it } from 'vitest';

import type { BuildVersionRequest } from '../shared/build.ts';
import { buildArtifacts } from './src/artifacts.ts';
import {
	captureContainerUploads,
	createPackageTarball,
	staticWoff2Bytes,
	staticWoffBytes,
	variableWoff2Bytes,
} from './tests/fixtures.ts';

const cffWoff2Bytes = loadFontFixture('synthetic-cff.woff2');

describe('container artifact builder', () => {
	const { bucket, uploads, uploaded } = captureContainerUploads();

	it('builds every published static artifact in package mode', async () => {
		serveTarball(
			'@fontsource/familypack/-/familypack-1.0.0.tgz',
			await createPackageTarball('familypack', false, [
				'latin-400-normal.woff2',
				'latin-400-normal-svg.woff2',
				'latin-400-normal-mono.woff2',
				'latin-400-normal.woff',
			]),
		);
		const request: BuildVersionRequest = {
			mode: 'static',
			tag: {
				id: 'familypack',
				version: '1.0.0',
			},
		};

		await expect(buildArtifacts(request)).resolves.toBe(5);

		expect([...uploads.keys()].sort()).toEqual([
			'familypack@1.0.0/latin-400-normal-mono.woff2',
			'familypack@1.0.0/latin-400-normal-svg.woff2',
			'familypack@1.0.0/latin-400-normal.ttf',
			'familypack@1.0.0/latin-400-normal.woff',
			'familypack@1.0.0/latin-400-normal.woff2',
		]);
	});

	it('copies v6 web fonts without also decoding desktop files', async () => {
		serveTarball(
			'@fontsource/abel/-/abel-6.0.0-rc.0.tgz',
			await createPackageTarball('abel'),
		);
		await buildArtifacts({
			mode: 'static-web',
			tag: { id: 'abel', version: '6.0.0-rc.0' },
		});
		expect([...uploads.keys()]).toEqual([
			'abel@6.0.0-rc.0/latin-400-normal.woff2',
		]);
	});

	it('publishes CFF as OTF and includes it in downloads', async () => {
		const tarball = await createPackageTarball(
			'abel',
			false,
			['latin-400-normal.woff2'],
			cffWoff2Bytes,
		);
		serveTarball('@fontsource/abel/-/abel-1.0.0.tgz', tarball);

		await buildArtifacts({
			mode: 'static',
			tag: { id: 'abel', version: '1.0.0' },
		});
		expect([...uploads.keys()].sort()).toEqual([
			'abel@1.0.0/latin-400-normal.otf',
			'abel@1.0.0/latin-400-normal.woff2',
		]);
		const otf = uploaded('abel@1.0.0/latin-400-normal.otf');
		expect((await otf.bytes()).slice(0, 4)).toEqual(
			new Uint8Array([0x4f, 0x54, 0x54, 0x4f]),
		);
		expect(otf.headers.get('Content-Type')).toBe('font/otf');
		uploads.clear();
		server.use(
			http.head(
				`${bucket}*.otf`,
				() => new Response(null, { headers: otf.headers }),
			),
		);
		await buildArtifacts({
			mode: 'download',
			staticVersion: '1.0.0',
			pinned: true,
			id: 'abel',
		});
		const archive = unzipSync(
			await uploaded('downloads/abel/static-1.0.0/variable-none.zip').bytes(),
		);
		expect(uploads.has('abel@1.0.0/latin-400-normal.otf')).toBe(false);
		expect(uploads.has('abel@1.0.0/latin-400-normal.woff2')).toBe(true);
		expect(Object.keys(archive)).toContain('static/abel-latin-400-normal.otf');
		expect(Object.keys(archive)).not.toContain(
			'static/abel-latin-400-normal.ttf',
		);
	});

	it('builds every published variable artifact in package mode', async () => {
		serveTarball(
			'@fontsource-variable/recursive/-/recursive-1.0.0.tgz',
			await createPackageTarball('recursive', true),
		);
		const request: BuildVersionRequest = {
			mode: 'variable',
			tag: {
				id: 'recursive',
				version: '1.0.0',
			},
		};

		await expect(buildArtifacts(request)).resolves.toBe(2);

		expect([...uploads.keys()].sort()).toEqual([
			'recursive@1.0.0/variable/latin-full-normal.woff2',
			'recursive@1.0.0/variable/latin-mono-normal.woff2',
		]);
	});

	it('keeps prepared webfonts in ZIPs without warming another copy', async () => {
		serveTarball(
			'@fontsource/abel/-/abel-6.0.0.tgz',
			await createPackageTarball(
				'abel',
				false,
				['latin-400-normal.woff2'],
				staticWoff2Bytes,
			),
		);
		await buildArtifacts({
			mode: 'download',
			id: 'abel',
			staticVersion: '6.0.0',
			prepared: { static: true, variable: false },
		});
		const archive = unzipSync(
			await uploaded('abel@6.0.0/download.zip').bytes(),
		);
		expect(archive['static/abel-latin-400-normal.woff2']).toEqual(
			staticWoff2Bytes,
		);
		expect([...uploads.keys()].sort()).toEqual([
			'abel@6.0.0/download.zip',
			'abel@6.0.0/latin-400-normal.ttf',
		]);
	});

	it('assembles download entries from the correct built artifacts', async () => {
		serveTarball(
			'@fontsource/familypack/-/familypack-1.0.0.tgz',
			await createPackageTarball('familypack'),
		);
		const request: BuildVersionRequest = {
			mode: 'download',
			staticVersion: '1.0.0',
			id: 'familypack',
		};

		await expect(buildArtifacts(request)).resolves.toBe(16);

		const archive = unzipSync(
			await uploaded('familypack@1.0.0/download.zip').bytes(),
		);
		expect(Object.keys(archive).sort()).toMatchSnapshot();
		expect(archive['static/familypack-latin-400-normal.woff2']).toEqual(
			staticWoff2Bytes,
		);
		expect(archive['static/familypack-latin-ext-700-normal.woff']).toEqual(
			staticWoffBytes,
		);
		expect(
			Array.from(archive['static/familypack-latin-700-normal.ttf'].slice(0, 4)),
		).toEqual([0, 1, 0, 0]);
	});

	it('combines exact package versions using published variable filenames', async () => {
		const fallbackFilename = 'fallback-mono-normal.woff2';
		// The static package supplies LICENSE; the variable package need not repeat it.
		const variableTarball = gzipSync(
			await packTar([
				{
					header: {
						name: `package/files/recursive-${fallbackFilename}`,
						size: variableWoff2Bytes.byteLength,
						type: 'file',
					},
					body: variableWoff2Bytes,
				},
			]),
		);
		serveTarball(
			'@fontsource/recursive/-/recursive-1.0.0.tgz',
			await createPackageTarball('recursive'),
		);
		serveTarball(
			'@fontsource-variable/recursive/-/recursive-2.0.0.tgz',
			variableTarball,
		);

		await buildArtifacts({
			mode: 'download',
			staticVersion: '1.0.0',
			variableVersion: '2.0.0',
			id: 'recursive',
		});

		const archive = unzipSync(
			await uploaded('recursive@1.0.0+vf@2.0.0/download.zip').bytes(),
		);
		expect(Object.keys(archive)).toEqual(
			expect.arrayContaining([
				'static/recursive-latin-400-normal.woff2',
				`variable/recursive-${fallbackFilename}`,
				'LICENSE',
			]),
		);
	});

	it('builds downloads from a variable package without a static package', async () => {
		serveTarball(
			'@fontsource-variable/recursive/-/recursive-2.0.0.tgz',
			await createPackageTarball('recursive', true),
		);
		await buildArtifacts({
			mode: 'download',
			variableVersion: '2.0.0',
			id: 'recursive',
		});

		const archive = unzipSync(
			await uploaded('recursive:vf@2.0.0/download.zip').bytes(),
		);
		expect(Object.keys(archive)).toContain('LICENSE');
		expect(Object.keys(archive).some((key) => key.startsWith('static/'))).toBe(
			false,
		);
		expect(
			Object.keys(archive).some((key) => key.startsWith('variable/')),
		).toBe(true);
	});

	it('publishes the download before warming finishes and keeps it if warming fails', async () => {
		serveTarball(
			'@fontsource/abel/-/abel-1.0.0.tgz',
			await createPackageTarball('abel'),
		);
		const warming = Promise.withResolvers<void>();
		const releaseUploads = Promise.withResolvers<void>();
		server.use(
			http.put(`${bucket}*.woff2`, async () => {
				warming.resolve();
				await releaseUploads.promise;
				return new Response(null, { status: 403 });
			}),
		);

		const build = buildArtifacts({
			mode: 'download',
			staticVersion: '1.0.0',
			id: 'abel',
		});
		try {
			await warming.promise;
			expect(uploads.has('abel@1.0.0/download.zip')).toBe(true);
		} finally {
			releaseUploads.resolve();
		}
		await expect(build).resolves.toBe(4);
		expect(uploads.has('abel@1.0.0/latin-400-normal.woff2')).toBe(false);
	});

	it('filters download artifacts to files published for that version', async () => {
		serveTarball(
			'@fontsource/familypack/-/familypack-1.0.0.tgz',
			await createPackageTarball('familypack', false, [
				'latin-400-normal.woff2',
				'latin-400-normal.woff',
				'latin-700-normal.woff2',
				'latin-700-normal.woff',
			]),
		);

		const request: BuildVersionRequest = {
			mode: 'download',
			staticVersion: '1.0.0',
			id: 'familypack',
		};

		await expect(buildArtifacts(request)).resolves.toBe(7);

		const archive = unzipSync(
			await uploaded('familypack@1.0.0/download.zip').bytes(),
		);
		expect(Object.keys(archive).sort()).toMatchSnapshot();
	});
});
