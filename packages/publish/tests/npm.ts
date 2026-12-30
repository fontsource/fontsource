import timers from 'node:timers/promises';

import { mockNpmClock } from '@fontsource-utils/testing/npm';
import { beforeEach, onTestFinished, vi } from 'vitest';

interface PublishResult {
	exitCode: number;
	stderr?: string;
}

export const upload = vi.fn<
	(args: string[]) => PublishResult | Promise<PublishResult>
>(() => {
	throw new Error('Unexpected npm upload');
});
beforeEach(() => {
	upload.mockReset();
});

// Installed before every publishing suite. Never run a real upload or a package script.
vi.mock('tinyexec', async (original) => {
	const { x } = await original<typeof import('tinyexec')>();
	return {
		x: (command: string, args: string[], options: Parameters<typeof x>[2]) => {
			if (
				command === 'npm' &&
				args[0] === 'pack' &&
				args.includes('--offline') &&
				args.includes('--ignore-scripts')
			) {
				return x(command, args, options);
			}
			if (
				command === 'npm' &&
				(args[0] === 'publish' || args[0] === 'deprecate')
			) {
				return upload(args);
			}
			throw new Error('Unexpected command in publishing test');
		},
	};
});

export function mockPublishWaits() {
	mockNpmClock();
	const sleep = vi
		.spyOn(timers, 'setTimeout')
		.mockImplementation(async (ms) => {
			vi.setSystemTime(Date.now() + (ms ?? 0));
		});
	onTestFinished(() => {
		sleep.mockRestore();
	});
}
