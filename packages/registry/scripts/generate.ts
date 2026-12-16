import { generateRegistry } from '../src/generate.ts';

const [
	googleRepository,
	googleRevision,
	googleIconsRepository,
	googleIconsRevision,
	namRepository,
	namRevision,
	fontFilesRepository,
	fontFilesRevision,
] = process.argv.slice(2);
if (
	!googleRepository ||
	!googleRevision ||
	!googleIconsRepository ||
	!googleIconsRevision ||
	!namRepository ||
	!namRevision ||
	!fontFilesRepository ||
	!fontFilesRevision ||
	process.argv.length !== 10
) {
	throw new Error(
		'Usage: generate.ts <google-fonts-repo> <google-commit> <google-icons-repo> <google-icons-commit> <nam-files-repo> <nam-commit> <font-files-repo> <font-files-commit>',
	);
}
await generateRegistry(
	googleRepository,
	googleRevision,
	googleIconsRepository,
	googleIconsRevision,
	namRepository,
	namRevision,
	fontFilesRepository,
	fontFilesRevision,
);
