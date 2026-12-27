import { checkDirectory } from '../src/font-check.ts';

const [directory, ...extra] = process.argv.slice(2);
if (!directory || extra.length) {
	throw new Error('Usage: mise run check-ots <directory>');
}
await checkDirectory(directory);
