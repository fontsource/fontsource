import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import type { CatalogFont, CatalogRequest } from '@/components/tools/model';
import { readPreview } from '@/components/tools/preview';
import { readDesktopFont } from '@/utils/original-font';
import type { Workbench } from './useFontWorkbench';

// Never replace files in an open session. Key each attempt to its navigation
// so a cancelled request can't populate a later visit to the same URL.
export function useCatalogFont(
	initial: CatalogRequest,
	{ sources, addFiles }: Workbench,
) {
	const { state, pathname, key } = useLocation();
	const navigate = useNavigate();
	const controller = useRef<AbortController | null>(null);
	const catalog =
		!sources.length && initial && 'source' in initial ? initial : null;
	const [catalogResult, setCatalogResult] = useState<{
		key: string;
		failed: boolean;
	}>();
	const attempt = catalogResult?.key === key ? catalogResult : undefined;
	const pending = catalog && !attempt;
	const failed = catalog && attempt?.failed;
	const openCatalog = useEffectEvent(
		(font: CatalogFont, bytes: Uint8Array<ArrayBuffer>) => {
			const draft = readPreview(state?.previewKey, font.id);
			const match =
				draft?.sourceHash === font.source.sha256 ? draft : undefined;
			setCatalogResult({ key, failed: false });
			void addFiles(
				[new File([bytes], font.source.filename)],
				{
					family: font.family,
					license: font.license,
					declaredVariant: font.source.declaredVariant,
					preview: match?.preview,
					styleCSS: match?.styleCSS,
				},
				match?.selection,
			);
		},
	);
	useEffect(() => {
		if (!pending) {
			return;
		}
		const request = new AbortController();
		controller.current = request;
		const { signal } = request;
		void readDesktopFont(catalog.source, signal)
			.then((bytes) => {
				if (!signal.aborted) {
					openCatalog(catalog, bytes);
				}
			})
			.catch(() => {
				if (!signal.aborted) {
					setCatalogResult({ key, failed: true });
				}
			});
		return () => {
			request.abort();
			controller.current = null;
		};
	}, [catalog, pending, key]);
	function clearCatalog() {
		if (initial) {
			// Route changes can wait for loader data; cancellation must not.
			controller.current?.abort();
			void navigate(pathname, { replace: true, preventScrollReset: true });
		}
	}

	return {
		opening: pending ? catalog : undefined,
		problem: failed
			? 'Couldn’t open the original font.'
			: !sources.length && initial && 'problem' in initial
				? initial.problem
				: undefined,
		retry: failed ? () => setCatalogResult(undefined) : undefined,
		clearCatalog,
	};
}
