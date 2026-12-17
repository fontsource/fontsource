import sampleUrl from '@fontsource-variable/ibm-plex-sans/files/ibm-plex-sans-latin-wght-normal.woff2?url';
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';

import { CarbonAd } from '@/components/CarbonAd';
import classes from './FontWorkbench.module.css';
import { useFace } from './fonts';
import type { CatalogRequest, FontToolPreset } from './model';
import { useCatalogFont } from './useCatalogFont';
import { useFontWorkbench } from './useFontWorkbench';
import { WorkbenchView } from './WorkbenchView';

interface Props {
	initialPreset?: FontToolPreset;
	initial: CatalogRequest;
	children: ReactNode;
}

export function FontWorkbench({ initialPreset, initial, children }: Props) {
	const workbench = useFontWorkbench(initialPreset);
	const catalog = useCatalogFont(initial, workbench);
	const { opening, clearCatalog } = catalog;
	const face = useFace(workbench.current?.file);
	const [sampleStatus, setSampleStatus] = useState<'loading' | 'failed'>();
	const sampleRequest = useRef<AbortController | null>(null);
	// History navigation can open a catalog font while the example is in flight.
	useLayoutEffect(() => {
		if (!opening) {
			return () => sampleRequest.current?.abort();
		}
	}, [opening]);
	async function example() {
		clearCatalog();
		const request = new AbortController();
		sampleRequest.current = request;
		setSampleStatus('loading');
		try {
			const [response, { default: license }] = await Promise.all([
				fetch(sampleUrl, { signal: request.signal }),
				import('@fontsource-variable/ibm-plex-sans/LICENSE?raw'),
			]);
			if (!response.ok) {
				throw new Error('Example unavailable');
			}
			const bytes = await response.blob();
			if (!request.signal.aborted) {
				await workbench.addFiles(
					[new File([bytes], 'ibm-plex-sans-latin.woff2')],
					{ family: 'IBM Plex Sans', license },
				);
			}
			setSampleStatus(undefined);
		} catch {
			setSampleStatus(request.signal.aborted ? undefined : 'failed');
		}
	}

	return (
		<WorkbenchView
			workbench={workbench}
			catalog={catalog}
			face={face}
			example={example}
			sampleStatus={sampleStatus}
			sponsor={
				<CarbonAd
					key={`${workbench.sources.length}:${workbench.preview.id}:${workbench.preset}:${workbench.hasResults}`}
					layout="horizontal"
					slotClassName={classes.sponsor}
				/>
			}
		>
			{children}
		</WorkbenchView>
	);
}
