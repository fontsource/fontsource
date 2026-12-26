// Keep the previous font-files workflow working until it switches to the
// separate confirmation job. This adapter is not bundled for new releases.
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { recordConfirmed } from './confirm.ts';

const { generated, replaced, targets } = await recordConfirmed('publish');
await writeFile(join(dirname(generated), 'targets'), `${targets.join('\n')}\n`);
await writeFile(join(dirname(generated), 'replaced'), replaced.join('\n'));
