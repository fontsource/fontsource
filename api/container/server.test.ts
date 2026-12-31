import { describe, expect, it } from 'vitest';

import { UploadError } from '../shared/build.ts';
import { createContainerApp } from './server.ts';
import { mockContainerBuild } from './tests/server.ts';

describe('container server', () => {
	it('serves the health endpoint', async () => {
		const response = await createContainerApp().request('/health');

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ status: 200 });
	});

	it('preserves the JSON not-found response', async () => {
		const response = await createContainerApp().request('/missing');

		expect(response.status).toBe(404);
		await expect(response.json()).resolves.toEqual({
			status: 404,
			error: 'Not Found.',
		});
	});

	it('forwards only the upload status to the Worker diagnostics header', async () => {
		const { app, buildArtifacts } = mockContainerBuild();
		buildArtifacts.mockRejectedValue(
			new UploadError(403, 'private upstream response'),
		);
		const response = await app.request('/build-version', {
			method: 'POST',
			body: JSON.stringify({
				mode: 'static',
				tag: { id: 'inter', version: '5.2.8' },
			}),
		});
		expect(response.status).toBe(500);
		expect(response.headers.get('X-Upload-Status')).toBe('403');
	});

	it.each([
		{ mode: 'static', tag: { id: 'inter' } },
		{ mode: 'download', id: 'inter' },
		{ mode: 'download', id: 'inter', staticVersion: '5.2.8', prepared: true },
	])('rejects malformed $mode requests before building', async (body) => {
		const { app, buildArtifacts } = mockContainerBuild();
		const response = await app.request('/build-version', {
			method: 'POST',
			body: JSON.stringify(body),
		});
		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			state: 'failed',
			buildKey: 'unknown',
			error: 'Invalid request payload. Expected JSON body.',
		});
		expect(buildArtifacts).not.toHaveBeenCalled();
	});

	it('runs one artifact build per container instance', async () => {
		const { app, buildArtifacts } = mockContainerBuild();
		const payload = {
			mode: 'static',
			tag: { id: 'inter', version: '5.2.8' },
			metadata: { id: 'inter' },
		} as const;
		const request = {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(payload),
		};

		const response = await app.request('/build-version', request);

		expect(response.status).toBe(200);
		expect(buildArtifacts).toHaveBeenCalledWith(payload);
		await expect(response.json()).resolves.toEqual({
			state: 'ready',
			buildKey: 'build:inter@5.2.8:static',
		});

		const duplicate = await app.request('/build-version', request);

		expect(duplicate.status).toBe(409);
		expect(buildArtifacts).toHaveBeenCalledTimes(1);
	});
});
