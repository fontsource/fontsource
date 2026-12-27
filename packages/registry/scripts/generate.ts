import { RevisionSchema } from '@fontsource-utils/formats/registry';
import { z } from 'zod';

import { generateRegistry } from '../src/generate.ts';

// Replay the four exact upstreams.json pins, never the current branches.
const pair = [z.string().min(1), RevisionSchema] as const;
const [
	google,
	googleRevision,
	icons,
	iconsRevision,
	nam,
	namRevision,
	files,
	filesRevision,
] = z.tuple([...pair, ...pair, ...pair, ...pair]).parse(process.argv.slice(2));
await generateRegistry({
	google: { repository: google, revision: googleRevision },
	googleIcons: { repository: icons, revision: iconsRevision },
	nam: { repository: nam, revision: namRevision },
	fontFiles: { repository: files, revision: filesRevision },
});
