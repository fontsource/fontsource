/**
 * Version target shared by the Worker and container.
 */
export interface BuildVersionTag {
	id: string;
	version: string;
}

// Color fallbacks are web alternatives, not additional desktop faces.
export const isDesktopSource = (filename: string) =>
	filename.endsWith('.woff2') && !/-(svg|mono)\.woff2$/.test(filename);

export interface BuildPackageRequest {
	mode: 'static' | 'static-web' | 'variable';
	tag: BuildVersionTag;
	prepared?: boolean;
}

export interface BuildDownloadRequest {
	mode: 'download';
	// During a rolling deployment, older Workers still read the unpinned ZIP key.
	pinned?: boolean;
	prepared?: { static: boolean; variable: boolean };
	staticVersion?: string;
	variableVersion?: string;
	id: string;
}

export type BuildVersionRequest = BuildDownloadRequest | BuildPackageRequest;

export interface BuildVersionResponse {
	state: 'ready';
	buildKey: string;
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
