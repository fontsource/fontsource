import { Button } from '@mantine/core';
import { useState } from 'react';

import { IconDownload } from '@/components/icons';
import { triggerBlobDownload } from '@/utils/download';
import type { RegistryFamily } from '@/utils/registry';
import classes from './FamilyUse.module.css';

export function OriginalFontsDownload({
	registry,
}: {
	registry: RegistryFamily;
}) {
	const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
	async function download() {
		setState('loading');
		try {
			const { createOriginalFontArchive } = await import(
				'@/utils/original-fonts'
			);
			triggerBlobDownload(
				`${registry.id}-originals.zip`,
				await createOriginalFontArchive(registry),
			);
			setState('idle');
		} catch {
			setState('failed');
		}
	}
	return (
		<>
			<Button
				className={classes.primaryButton}
				loading={state === 'loading'}
				leftSection={
					<IconDownload aria-hidden height={18} stroke="currentColor" />
				}
				onClick={download}
			>
				Download original fonts (.zip)
			</Button>
			{state === 'failed' && (
				<span role="alert">
					Could not download every original file. Please try again.
				</span>
			)}
		</>
	);
}
