import { getSourceCapabilities, listLanguages } from '@fontsource-utils/api';
import {
	observer,
	useMount,
	useObservable,
	useValue,
} from '@legendapp/state/react';
import { useIsomorphicEffect } from '@mantine/hooks';
import {
	createContext,
	type PropsWithChildren,
	useContext,
	useEffect,
	useState,
} from 'react';
import { useLocation } from 'react-router';

import { readSearch } from '@/utils/preview-handoff';
import {
	clamp,
	createPreviewEditorSetup,
	enabledByDefaultFeatureTags,
	getActiveAxes,
	getActiveFeatureTags,
	getActiveSource,
	getAdjustableAxes,
	getAvailableWeights,
	type PreviewEditorModel,
	type PreviewEditorProps,
	previewMode,
} from './FamilyPreviewState';

const PreviewEditorContext = createContext<PreviewEditorModel | null>(null);
const previewTimeoutMs = 12_000;
const compactPreviewQuery = '(max-width: 48em)';
const compactHeadlineMaxSize = 56;

const usePreviewEditor = () => {
	const model = useContext(PreviewEditorContext);
	if (!model) {
		throw new Error('Preview editor context is unavailable');
	}
	return model;
};

const PreviewCapabilitiesLoader = observer(() => {
	const model = usePreviewEditor();
	const activeSource = useValue(() => getActiveSource(model));
	const { capabilitiesBySource } = model.state$;
	const hasCachedCapabilities = useValue(
		() =>
			activeSource &&
			capabilitiesBySource[activeSource.sha256].get() !== undefined,
	);

	useEffect(() => {
		if (!activeSource || hasCachedCapabilities) {
			return;
		}
		const controller = new AbortController();
		let current = true;
		const timeoutId = window.setTimeout(
			() => controller.abort(),
			previewTimeoutMs,
		);

		const { sha256 } = activeSource;
		void getSourceCapabilities({ sha256 }, { signal: controller.signal })
			.catch(() => null)
			.then((capabilities) => {
				window.clearTimeout(timeoutId);
				if (current) {
					capabilitiesBySource[sha256].set(capabilities);
				}
			});

		return () => {
			current = false;
			window.clearTimeout(timeoutId);
			controller.abort();
		};
	}, [activeSource, hasCachedCapabilities, capabilitiesBySource]);

	return null;
});

const PreviewLanguageLoader = observer(() => {
	const { state$, languageCatalog, registry, capabilities } =
		usePreviewEditor();
	const status = useValue(state$.catalog.status);
	useEffect(() => {
		if (status !== 'loading' || !languageCatalog) {
			return;
		}
		const controller = new AbortController();
		const { varyingRange } = languageCatalog;
		const timeout = window.setTimeout(() => {
			controller.abort();
			state$.catalog.status.set('failed');
		}, previewTimeoutMs);
		async function load() {
			try {
				const [catalog, { previewLanguages }] = await Promise.all([
					listLanguages({ signal: controller.signal }),
					import('@/utils/language/preview'),
				]);
				if (controller.signal.aborted) {
					return;
				}
				state$.catalog.set({
					status: 'ready',
					languages: previewLanguages(
						catalog,
						registry,
						capabilities,
						varyingRange,
					),
				});
			} catch {
				if (!controller.signal.aborted) {
					state$.catalog.status.set('failed');
				}
			} finally {
				window.clearTimeout(timeout);
			}
		}
		void load();
		return () => {
			controller.abort();
			window.clearTimeout(timeout);
		};
	}, [state$, languageCatalog, registry, capabilities, status]);
	return null;
});

const PreviewRuntimeEffects = observer(() => {
	const model = usePreviewEditor();
	const adjustableAxes = useValue(() => getAdjustableAxes(model));
	const activeAxes = useValue(() => getActiveAxes(model));
	const featureTags = useValue(() => getActiveFeatureTags(model));
	const { mode } = model;
	const weight = useValue(model.state$.typographyByMode[mode].weight);
	useIsomorphicEffect(() => {
		if (
			model.familyKind === 'symbols' ||
			!window.matchMedia(compactPreviewQuery).matches
		) {
			return;
		}

		const initialHeadline = model.initialTypography.headline;
		const previousSize = initialHeadline.size;
		const compactSize = Math.min(previousSize, compactHeadlineMaxSize);
		if (compactSize === previousSize) {
			return;
		}

		initialHeadline.size = compactSize;
		if (model.state$.typographyByMode.headline.size.peek() === previousSize) {
			model.state$.typographyByMode.headline.size.set(compactSize);
		}
	}, [model]);

	useEffect(() => {
		const current = model.state$.axisValues.peek();
		const next = Object.fromEntries(
			adjustableAxes.map((axis) => [
				axis.tag,
				clamp(current[axis.tag] ?? axis.default, axis.min, axis.max),
			]),
		);
		const unchanged =
			Object.keys(current).length === Object.keys(next).length &&
			Object.entries(next).every(([tag, value]) => current[tag] === value);
		if (!unchanged) {
			model.state$.axisValues.set(next);
		}
	}, [adjustableAxes, model]);

	useEffect(() => {
		const weightAxis = activeAxes.find((axis) => axis.tag === 'wght');
		const availableWeights = getAvailableWeights(model.metadata.weights);
		const min = weightAxis?.min ?? Math.min(...availableWeights);
		const max = weightAxis?.max ?? Math.max(...availableWeights);
		const nextWeight = clamp(weight, min, max);
		if (nextWeight !== weight) {
			model.state$.typographyByMode[mode].weight.set(nextWeight);
		}
	}, [activeAxes, mode, model, weight]);

	useEffect(() => {
		const values = model.state$.featureValues.peek();
		const missing = featureTags.filter((tag) => values[tag] === undefined);
		if (!missing.length) {
			return;
		}
		model.state$.featureValues.set({
			...values,
			...Object.fromEntries(
				missing.map((tag) => [tag, enabledByDefaultFeatureTags.has(tag)]),
			),
		});
	}, [featureTags, model]);

	return null;
});

const PreviewProvider = ({
	children,
	...props
}: PropsWithChildren<PreviewEditorProps>) => {
	const { metadata, languages, languageCatalog } = props;
	const [setup] = useState(() => createPreviewEditorSetup(props));
	const state$ = useObservable(() => setup.editorValue);
	const location = useLocation();
	const mode = previewMode(
		setup.familyKind,
		new URLSearchParams(location.search).get('view'),
	);
	// React initializes controlled textareas from their server text on hydration.
	// Snapshot a draft typed while the client bundle was still downloading.
	const [draft] = useState(() => {
		if (typeof document === 'undefined') {
			return;
		}
		const preview = document.querySelector<HTMLElement>(
			'[data-preview-family]',
		);
		if (preview?.dataset.previewFamily === metadata.id) {
			const drafts = [...preview.querySelectorAll('textarea')].filter(
				(field) => field.value !== field.defaultValue,
			);
			// Waterfall rows are independent until React takes over.
			return (
				drafts.find((field) => field === document.activeElement) ?? drafts[0]
			)?.value;
		}
		return undefined;
	});
	// History state survives reloads but is unavailable to the server.
	useMount(() => {
		if (draft !== undefined) {
			state$.customText.set(draft);
			return;
		}
		const search = readSearch(
			location.state?.searchKey ?? location.key,
			metadata.id,
		);
		if (!location.state && !search) {
			return;
		}
		const previewLanguageId = search
			? search.language?.id
			: location.state.previewLanguageId;
		if (
			languageCatalog &&
			previewLanguageId &&
			!languages.some(({ id }) => id === previewLanguageId)
		) {
			// Keep the discovery sample usable while fetching the full paragraph.
			if (search?.language) {
				state$.catalog.languages.set([...languages, search.language]);
			}
			state$.catalog.status.set('loading');
		}
		state$.assign({
			selectedLanguageId: previewLanguageId ?? '',
			customText: search?.text ?? null,
		});
	});
	const model: PreviewEditorModel = {
		...props,
		mode,
		state$,
		familyKind: setup.familyKind,
		initialTypography: setup.initialTypography,
	};

	return (
		<PreviewEditorContext.Provider value={model}>
			<PreviewRuntimeEffects />
			{languageCatalog && <PreviewLanguageLoader />}
			{children}
		</PreviewEditorContext.Provider>
	);
};

export { PreviewCapabilitiesLoader, PreviewProvider, usePreviewEditor };
