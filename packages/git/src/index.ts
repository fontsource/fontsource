import { execFileSync } from 'node:child_process';

export interface GitTree {
	revision: string;
	paths: readonly string[];
	read: (path: string) => Buffer;
}

export interface GitSnapshot extends GitTree {
	lastChanged: (
		path: string,
		exclude?: readonly string[],
		ignoreEdit?: {
			file: string;
			unchanged: (before: Buffer, after: Buffer) => boolean;
		},
	) => { revision: string; date: string };
}

const MAX_GIT_OUTPUT = 512 * 1024 * 1024;

const runGitBuffer = (repository: string, args: string[]): Buffer =>
	execFileSync('git', ['-C', repository, ...args], {
		maxBuffer: MAX_GIT_OUTPUT,
		stdio: ['ignore', 'pipe', 'pipe'],
	});

export const runGitText = (repository: string, args: string[]): string =>
	runGitBuffer(repository, args).toString('utf8').trim();

// Git quotes names in line-oriented output. Keep whitespace and UTF-8 paths intact.
function gitPaths(repository: string, command: string, ...args: string[]) {
	const bytes = runGitBuffer(repository, [command, '-z', ...args]);
	// Never alias two distinct paths through a replacement character.
	return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
		.decode(bytes)
		.split('\0')
		.filter(Boolean);
}

export const getGitRevision = (repository: string): string =>
	runGitText(repository, ['rev-parse', 'HEAD']);

export const assertGitPathClean = (repository: string, path: string): void => {
	if (
		runGitText(repository, [
			'status',
			'--porcelain=v1',
			'--untracked-files=all',
			'--',
			path,
		])
	) {
		throw new Error(`${path} must match HEAD before it can be archived`);
	}
};

/** Read committed files without making claims about their history. */
export const openGitTree = (
	repository: string,
	revision: string,
	pathspecs: readonly string[] = [],
): GitTree => {
	if (!/^[0-9a-f]{40}$/.test(revision)) {
		throw new Error('Revision must be a full lowercase 40-character commit');
	}
	const resolved = runGitText(repository, [
		'rev-parse',
		'--verify',
		`${revision}^{commit}`,
	]);
	if (resolved !== revision) {
		throw new Error(`Revision ${revision} did not resolve exactly`);
	}
	const paths = gitPaths(
		repository,
		'ls-tree',
		'-r',
		'--name-only',
		revision,
		'--',
		...pathspecs,
	).sort();

	return {
		revision,
		paths,
		read: (path) => runGitBuffer(repository, ['show', `${revision}:${path}`]),
	};
};

/** Open one immutable Git tree with the history required for provenance. */
export const openGitSnapshot = (
	repository: string,
	revision: string,
	pathspecs: readonly string[] = [],
): GitSnapshot => {
	const shallow = runGitText(repository, [
		'rev-parse',
		'--is-shallow-repository',
	]);
	if (shallow !== 'false') {
		throw new Error('Registry generation requires complete Git history');
	}

	return {
		...openGitTree(repository, revision, pathspecs),
		lastChanged: (path, exclude = [], ignoreEdit) => {
			let from = revision;
			while (true) {
				const [header, ...changes] = runGitText(repository, [
					'log',
					'-1',
					'--format=%H%x00%cs%x00%P',
					...(ignoreEdit ? ['--no-renames', '--name-status'] : []),
					from,
					'--',
					path,
					...exclude.map((file) => `:(exclude,literal)${file}`),
				]).split('\n\n');
				const [commit, date, parent] = (header ?? '').split('\0');
				if (
					!commit ||
					!date ||
					!/^[0-9a-f]{40}$/.test(commit) ||
					!/^\d{4}-\d{2}-\d{2}$/.test(date)
				) {
					throw new Error(`Unable to determine the last change for ${path}`);
				}
				// Never skip a creation, merge, or change to another source file.
				if (
					!ignoreEdit ||
					!parent ||
					parent.includes(' ') ||
					changes[0] !== `M\t${ignoreEdit.file}` ||
					!ignoreEdit.unchanged(
						runGitBuffer(repository, ['show', `${parent}:${ignoreEdit.file}`]),
						runGitBuffer(repository, ['show', `${commit}:${ignoreEdit.file}`]),
					)
				) {
					return { revision: commit, date };
				}
				from = parent;
			}
		},
	};
};

// Compare commit trees, including both ends of a rename. Neither a checkout
// of the files nor their history is needed in sparse CI clones.
export function changedPaths(
	repository: string,
	from: string,
	to: string,
	paths: readonly string[],
) {
	return gitPaths(
		repository,
		'diff-tree',
		'-r',
		'--name-only',
		'--no-renames',
		from,
		to,
		'--',
		...paths,
	);
}

// Include untracked work as well as staged and unstaged changes.
export function workingTreeChanges(repository: string, base: string) {
	const ancestor = runGitText(repository, ['merge-base', '--', 'HEAD', base]);
	return [
		...gitPaths(repository, 'diff', '--name-only', '--no-renames', ancestor),
		...gitPaths(
			repository,
			'ls-files',
			'--full-name',
			'-o',
			'--exclude-standard',
			':/',
		),
	];
}

export function fetchMain(repository: string) {
	runGitText(repository, [
		'fetch',
		'--depth=1',
		'--filter=blob:none',
		'origin',
		'refs/heads/main',
	]);
	return runGitText(repository, ['rev-parse', 'FETCH_HEAD']);
}

// A pinned commit can be absent from actions/checkout's depth-one clone.
export function fetchRevision(repository: string, revision: string) {
	if (!/^[0-9a-f]{40}$/.test(revision)) {
		throw new Error('Invalid pinned revision');
	}
	if (getGitRevision(repository) !== revision) {
		runGitText(repository, [
			'fetch',
			'--depth=1',
			'--filter=blob:none',
			'origin',
			revision,
		]);
	}
}
