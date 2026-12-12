import {
	createContext,
	type Dispatch,
	type ReactNode,
	type RefObject,
	type SetStateAction,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import invariant from 'tiny-invariant';

import {
	defaultOutput,
	type FontOutputSettings,
	type FontSourceEntry,
	type FontToolPreset,
} from './model';

interface FontToolsSession {
	nextSourceId: RefObject<number>;
	stopRequested: RefObject<boolean>;
	sources: FontSourceEntry[];
	setSources: Dispatch<SetStateAction<FontSourceEntry[]>>;
	outputs: Record<FontToolPreset, FontOutputSettings>;
	setOutputs: Dispatch<
		SetStateAction<Record<FontToolPreset, FontOutputSettings>>
	>;
	activePreset: FontToolPreset | undefined;
	setActivePreset: Dispatch<SetStateAction<FontToolPreset | undefined>>;
}

const FontToolsContext = createContext<FontToolsSession | undefined>(undefined);

export const FontToolsProvider = ({ children }: { children: ReactNode }) => {
	const nextSourceId = useRef(0);
	const stopRequested = useRef(false);
	const [sources, setSources] = useState<FontSourceEntry[]>([]);
	const [outputs, setOutputs] = useState(() => ({
		converter: defaultOutput('converter'),
		optimizer: defaultOutput('optimizer'),
	}));
	const [activePreset, setActivePreset] = useState<FontToolPreset>();

	useEffect(() => {
		stopRequested.current = false;
		return () => {
			stopRequested.current = true;
		};
	}, []);

	const session = useMemo(
		() => ({
			nextSourceId,
			stopRequested,
			sources,
			setSources,
			outputs,
			setOutputs,
			activePreset,
			setActivePreset,
		}),
		[sources, outputs, activePreset],
	);

	return (
		<FontToolsContext.Provider value={session}>
			{children}
		</FontToolsContext.Provider>
	);
};

export const useFontToolsSession = () => {
	const session = useContext(FontToolsContext);
	invariant(session, 'useFontWorkbench must be used within FontToolsProvider.');
	return session;
};
