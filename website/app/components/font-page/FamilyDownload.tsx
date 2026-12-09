import { Button } from '@mantine/core';
import { useState } from 'react';

import { IconDownload } from '@/components/icons';
import { triggerBlobDownload } from '@/utils/download';
import type { PackageVersions } from '@/utils/family-download';
import type { RegistryFamily } from '@/utils/registry';
import classes from './FamilyUse.module.css';

export function FamilyDownload({
	registry,
	versions,
}: {
	registry: RegistryFamily;
	versions: PackageVersions;
}) {
	const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
	async function download() {
		setState('loading');
		try {
			const { createFamilyArchive } = await import('@/utils/family-download');
			triggerBlobDownload(
				`${registry.id}.zip`,
				await createFamilyArchive(registry, versions),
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
				Download complete family (.zip)
			</Button>
			{state === 'failed' && (
				<span role="alert">
					Could not download the complete family. Please try again.
				</span>
			)}
		</>
	);
}
