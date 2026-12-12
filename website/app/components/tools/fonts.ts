import { useEffect, useId, useState } from 'react';

import type { InspectedSource } from './model';

export const defaultSample = 'Daydream';

export type LoadedFont = InspectedSource & { face: string | null };

// Registration is only for rendering. File inspection belongs to the shared batch.
export function useFace(file?: File) {
	const face = `Workbench-${useId().replace(/[^a-z0-9]/gi, '')}`;
	const [status, setStatus] = useState<{ file: File; ready: boolean }>();
	useEffect(() => {
		if (!file) {
			setStatus(undefined);
			return;
		}
		let active = true;
		const url = URL.createObjectURL(file);
		const font = new FontFace(face, `url("${url}")`);
		font
			.load()
			.then(() => {
				if (active) {
					document.fonts.add(font);
					setStatus({ file, ready: true });
				}
			})
			.catch(() => {
				if (active) {
					setStatus({ file, ready: false });
				}
			});
		return () => {
			active = false;
			document.fonts.delete(font);
			URL.revokeObjectURL(url);
		};
	}, [file, face]);
	return !status || status.file !== file
		? undefined
		: status.ready
			? face
			: null;
}
