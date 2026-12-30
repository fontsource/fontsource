import { GlyphtContext, type WoffCompressionContext } from '@glypht/core';

import { WebFontCompression } from './woff2';

/**
 * Shared Glypht and WOFF contexts for font work.
 *
 * Reuse one instance across multiple operations, then call `destroy()`.
 */
export interface FontContext {
	readonly glyphtContext: GlyphtContext;
	readonly compressionContext: WoffCompressionContext;
	destroy: () => void;
}

/**
 * Creates and initializes the WASM contexts required for font processing.
 *
 * @returns A FontContext object.
 */
export const createFontContext = (): FontContext => {
	const glyphtContext = new GlyphtContext();
	const compressionContext = new WebFontCompression();

	return {
		glyphtContext,
		compressionContext,
		destroy: () => {
			glyphtContext.destroy();
			compressionContext.destroy();
		},
	};
};

/** Share one context for a job and release it after all font work settles. */
export async function withFontContext<T>(
	run: (context: FontContext) => Promise<T>,
): Promise<T> {
	const context = createFontContext();
	try {
		return await run(context);
	} finally {
		context.destroy();
	}
}
