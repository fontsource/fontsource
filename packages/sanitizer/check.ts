import { checkDirectory } from '@fontsource-utils/sanitizer';

const [directory, ...extra] = process.argv.slice(2);
if (!directory || extra.length) {
	throw new Error('Usage: mise run check-ots <directory>');
}
await checkDirectory(directory);
