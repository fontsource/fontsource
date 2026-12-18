import { UnicodeSet } from '@ayuhito/unicode-set';
import type { ReactNode } from 'react';

import classes from '@/features/font-tools/FontWorkbench.module.css';
import type { LoadedFont } from '@/features/font-tools/fonts';
import type { FontArtifact } from '@/features/font-tools/model';

export const font: LoadedFont = {
	id: 1,
	file: new File([new Uint8Array(85200)], 'IBMPlexSans.woff2'),
	face: 'IBM Plex Sans Variable',
	inspection: {
		familyName: 'IBM Plex Sans',
		subfamilyName: 'Regular',
		fontVersion: '1.0',
		glyphs: 566,
		style: 'normal',
		weight: { min: 100, max: 700, default: 400 },
		axes: [{ tag: 'wght', min: 100, max: 700, default: 400 }],
		coverage: new UnicodeSet([
			[32, 126],
			[160, 255],
		]),
		features: { gsub: ['liga', 'smcp', 'onum'], gpos: ['kern'] },
		tables: ['GSUB', 'GPOS', 'fvar'],
	},
};
export const staticFont: LoadedFont = {
	...font,
	id: 2,
	file: new File([new Uint8Array(40000)], 'SourceCodePro-Regular.ttf'),
	face: 'Source Code Pro Variable',
	inspection: {
		...font.inspection,
		familyName: 'Source Code Pro',
		weight: 400,
		axes: [],
	},
};
export const artifacts: FontArtifact[] = [
	{
		filename: 'ibm-plex-sans.woff2',
		format: 'woff2',
		data: new Uint8Array(24300),
		sourceId: 1,
	},
	{ filename: 'index.css', format: 'css', data: new Uint8Array(380) },
];
export const ToolPanel = ({ children }: { children: ReactNode }) => (
	<div
		className={classes.workspace}
		style={{ display: 'block', maxWidth: 420 }}
	>
		<div className={classes.export}>
			<div className={classes.settings}>{children}</div>
		</div>
	</div>
);
