import { getFontPairings } from '@fontsource-utils/api';

import { apiOptions } from '@/utils/api.server';
import { getResponseStatus } from '@/utils/registry-request.server';
import { pairingOptions } from './api';

export async function pairingPage(
	id: string,
	preferred: string | undefined,
	signal: AbortSignal,
) {
	try {
		return await getFontPairings(
			{ id, preferred },
			{ ...apiOptions(signal), ...pairingOptions },
		);
	} catch (error) {
		signal.throwIfAborted();
		return getResponseStatus(error) === 404 ? null : undefined;
	}
}
