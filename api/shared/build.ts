import { z } from 'zod';

// Color fallbacks are web alternatives, not additional desktop faces.
export const isDesktopSource = (filename: string) =>
	filename.endsWith('.woff2') && !/-(svg|mono)\.woff2$/.test(filename);

const version = z.string().min(1);
const packageRequest = z.looseObject({
	mode: z.enum(['static', 'static-web', 'variable']),
	tag: z.object({ id: z.string().min(1), version }),
	prepared: z.boolean().optional(),
});

const downloadRequest = z
	.looseObject({
		mode: z.literal('download'),
		// During a rolling deployment, older Workers still read the unpinned ZIP key.
		pinned: z.boolean().optional(),
		prepared: z
			.object({ static: z.boolean(), variable: z.boolean() })
			.optional(),
		staticVersion: version.optional(),
		variableVersion: version.optional(),
		id: z.string().min(1),
	})
	.refine(
		({ staticVersion, variableVersion }) => staticVersion || variableVersion,
	);

export const BuildRequestSchema = z.discriminatedUnion('mode', [
	packageRequest,
	downloadRequest,
]);
export type BuildPackageRequest = z.infer<typeof packageRequest>;
export type BuildVersionTag = BuildPackageRequest['tag'];
export type BuildDownloadRequest = z.infer<typeof downloadRequest>;
export type BuildVersionRequest = z.infer<typeof BuildRequestSchema>;

const BuildResponseSchema = z.object({
	state: z.literal('ready'),
	buildKey: z.string().min(1),
});
export type BuildVersionResponse = z.infer<typeof BuildResponseSchema>;

export function parseBuildResponse(
	input: unknown,
	expectedKey: string,
): BuildVersionResponse {
	const result = BuildResponseSchema.safeParse(input);
	if (!result.success || result.data.buildKey !== expectedKey) {
		throw new Error('Invalid artifact builder response');
	}
	return result.data;
}

export interface BuildVersionFailure {
	state: 'failed';
	buildKey: string;
	status: number;
	error: string;
}

interface BuildVersionBuilding {
	state: 'building';
	buildKey: string;
}

export type BuildVersionResult = BuildVersionResponse | BuildVersionFailure;
export type BuildVersionStatus = BuildVersionBuilding | BuildVersionFailure;

export const getBuildKey = (request: BuildVersionRequest): string =>
	request.mode === 'download' && request.pinned
		? `build:download:${request.id}:${request.staticVersion ?? '-'}:${request.variableVersion ?? '-'}`
		: request.mode === 'download'
			? request.staticVersion
				? `build:${request.id}@${request.staticVersion}${request.variableVersion && request.variableVersion !== request.staticVersion ? `+vf@${request.variableVersion}` : ''}:download`
				: `build:${request.id}:vf@${request.variableVersion}:download`
			: `build:${request.tag.id}@${request.tag.version}:${request.mode}`;

export class UploadError extends Error {
	readonly status: number;
	constructor(status: number, message: string) {
		super(message);
		this.status = status;
		this.name = 'UploadError';
	}
}
