import { z } from 'zod';

import { revisionSchema } from '../src/families/schema.ts';
import { generateRegistry } from '../src/generate.ts';

// Replay the four exact upstreams.json pins, never the current branches.
const pair = [z.string().min(1), revisionSchema] as const;
const inputs = z
	.tuple([...pair, ...pair, ...pair, ...pair])
	.parse(process.argv.slice(2));
await generateRegistry(...inputs);
