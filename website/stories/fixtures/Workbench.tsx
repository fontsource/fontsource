import { fn } from 'storybook/test';

import { ExportPanel } from '@/features/font-tools/ExportPanel';
import classes from '@/features/font-tools/FontWorkbench.module.css';
import { Inspect } from '@/features/font-tools/Inspect';
import {
	defaultOutput,
	type FontToolPreset,
	groupFamilies,
} from '@/features/font-tools/model';
import { useWorkbenchSession } from '@/features/font-tools/useWorkbenchSession';
import {
	WorkbenchExport,
	WorkbenchView,
} from '@/features/font-tools/WorkbenchView';
import { artifacts, font, staticFont } from './tools';

type Panel = 'inspect' | 'export' | 'both';
interface WorkbenchProps {
	panel?: Panel;
	preset?: FontToolPreset;
	source?: 'variable' | 'static' | 'batch' | 'unsupported';
	phase?: 'ready' | 'processing' | 'stopping' | 'complete' | 'failed';
	path?: string;
	fixedWeight?: number;
	text?: string;
}

export function Workbench(props: WorkbenchProps) {
	return <WorkbenchPreview key={JSON.stringify(props)} {...props} />;
}

function WorkbenchPreview({
	panel = 'both',
	preset = 'optimizer',
	source = 'variable',
	phase = 'ready',
	path = './files',
	fixedWeight,
	text,
}: WorkbenchProps) {
	const sources =
		source === 'batch'
			? [font, staticFont]
			: [source === 'static' ? staticFont : font];
	const familyId = groupFamilies(sources)[0].id;
	const optimizer = { ...defaultOutput('optimizer'), path, fixedWeight };
	if (phase === 'complete' && sources.length === 1) {
		optimizer.characters = {
			...optimizer.characters,
			mode: 'text',
			linked: true,
		};
	}
	const { state, setIsProcessing } = useWorkbenchSession(preset, {
		sources,
		preview: { text },
		optimizer,
		processing: phase === 'processing' || phase === 'stopping',
		result:
			phase === 'complete'
				? {
						artifacts: artifacts.map((artifact) => ({ ...artifact, familyId })),
						errors: {},
					}
				: phase === 'failed'
					? {
							artifacts: [],
							errors: { [familyId]: 'The font could not be optimized.' },
						}
					: undefined,
	});
	const workbench = {
		...state,
		addFiles: fn(async () => {}),
		processFiles: fn(async () => {}),
		downloadAll: fn(async () => {}),
		downloadArtifact: fn(),
		isCreatingZip: false,
		isStopping: phase === 'stopping',
		progress: { text: 'Optimizing IBM Plex Sans…', value: 63 },
		stopProcessing: () => setIsProcessing(false),
	};
	const face =
		source === 'unsupported'
			? null
			: (sources.find((s) => s.id === state.current?.id)?.face ?? null);
	if (panel === 'both') {
		return (
			<WorkbenchView workbench={workbench} face={face}>
				Font tools
			</WorkbenchView>
		);
	}
	return (
		<section
			className={classes.workspace}
			style={{ display: 'block', maxWidth: panel === 'export' ? 420 : 800 }}
		>
			{panel === 'export' ? (
				<section className={classes.export} aria-label="Export">
					<WorkbenchExport workbench={workbench} disabled={state.isProcessing}>
						<ExportPanel workbench={workbench} />
					</WorkbenchExport>
				</section>
			) : (
				<div className={classes.files}>
					<Inspect
						font={{ ...state.current, face }}
						workbench={workbench}
						disabled={state.isProcessing}
						onSubset={state.selectCharacters}
					/>
				</div>
			)}
		</section>
	);
}
