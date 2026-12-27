import { vi } from 'vitest';

import type { BuildVersionRequest } from '../../shared/build.ts';
import { createContainerApp } from '../server.ts';

export function mockContainerBuild() {
	const buildArtifacts = vi
		.fn<(request: BuildVersionRequest) => Promise<number>>()
		.mockResolvedValue(3);
	return { app: createContainerApp(buildArtifacts), buildArtifacts };
}
