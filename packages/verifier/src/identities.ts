import { compareStrings } from '@fontsource-utils/formats/content';
import { packagerIdentity } from '@fontsource-utils/packager/identity';
import { localBuildInputs } from '@fontsource-utils/registry/archive-plan';
import {
	artifactIdentity,
	processorIdentities,
} from '@fontsource-utils/registry/artifacts';
import { registryData } from '@fontsource-utils/registry/data';

const { compiler, processor } = await processorIdentities();
const packager = await packagerIdentity();
const inputs = await localBuildInputs(registryData, 'live');
if (!inputs.size) {
	throw new Error('Expected a populated registry');
}
const artifacts = Object.fromEntries(
	[...inputs]
		.sort(([a], [b]) => compareStrings(a, b))
		.map(([id, input]) => [id, artifactIdentity(processor, input)]),
);
console.log(
	JSON.stringify({ compiler, processor, packager, artifacts }, null, 2),
);
