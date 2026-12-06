export interface Git {
	name: string;
	email: string;
}

export interface PackageJson {
	name: string;
	version: string;
	publishHash?: string;
}

export interface Context {
	packages: string[];
	exclude?: string[];
	commitMessage: string;
	updateMessage?: string;
	git?: Git;
	noVerify?: boolean;
	force?: boolean;
	yes?: boolean;
}

export interface ChangedFlags {
	packages?: string;
	ignoreExtension?: string;
	commitMessage?: string;
}
interface ChangedObj {
	name: string;
	path: string;
	hash: string;
	version: string;
}

export type ChangedList = ChangedObj[];
export interface BumpFlags extends ChangedFlags {
	noVerify?: string;
	forcePublish?: boolean;
	yes?: boolean;
}

export interface PublishFlags extends BumpFlags {
	provenance?: boolean;
	git?: boolean;
	report?: string;
}

export type Flags = ChangedFlags | BumpFlags | PublishFlags;

export interface BumpObject extends ChangedObj {
	bumpVersion: string;
	noPublish?: boolean;
}
