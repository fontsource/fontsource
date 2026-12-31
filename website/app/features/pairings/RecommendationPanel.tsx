import * as css from '@ayuhito/unicode-set/css';
import { ApiError, getFontPairings } from '@fontsource-utils/api';
import {
	covers,
	type FontPairings,
	type Position,
	setSize,
} from '@fontsource-utils/formats/pairings';
import { VisuallyHidden } from '@mantine/core';
import { IconArrowRight } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';

import { SegmentedField } from '@/design-system/controls/SegmentedField';
import { Feedback } from '@/design-system/patterns/Feedback';
import { ProjectAddButton } from '@/features/projects/ProjectAddButton';
import { formatFontLabel } from '@/utils/font-labels';
import { pairingOptions } from './api';
import s from './Recommendations.module.css';
import { Faces, Specimen } from './Specimen';

// Restore focus to the companion link on Back, even after delayed discovery.
const visits = new Map<string, { position: Position; id?: string }>();

function remember(key: string, position: Position, id?: string) {
	visits.delete(key);
	visits.set(key, { position, id });
	const oldest = visits.keys().next().value;
	if (visits.size > 20 && oldest) {
		visits.delete(oldest);
	}
}

export default function RecommendationPanel({
	page,
	id,
	previewRole,
	preview,
	preferred,
	language,
	weight,
	italic,
}: {
	page: FontPairings | null | undefined;
	id: string;
	previewRole?: Position;
	preview?: string;
	preferred?: string;
	language?: string;
	weight?: number;
	italic?: boolean;
}) {
	const { key } = useLocation();
	const visit = visits.get(key);
	const focus = useRef(visit?.id);
	const [choice, setChoice] = useState(visit?.position ?? previewRole);
	// The loader already returned both roles. A deliberate Preview selection
	// needs one new public projection, never a request containing custom text.
	const [result, setResult] = useState(
		page && (language || weight || italic || preview) ? undefined : page,
	);
	const [failed, setFailed] = useState(page === undefined);
	const expanded = Boolean(preview);
	useEffect(() => {
		if (result !== undefined || failed) {
			return;
		}
		const controller = new AbortController();
		getFontPairings(
			{
				id,
				language,
				preferred: language ? undefined : preferred,
				weight,
				italic: italic ? '1' : undefined,
				view: expanded ? 'candidates' : undefined,
			},
			{ ...pairingOptions, signal: controller.signal },
		)
			.then((data) => {
				if (!controller.signal.aborted) {
					setResult(data);
				}
			})
			.catch((error: unknown) => {
				if (controller.signal.aborted) {
					return;
				}
				if (error instanceof ApiError && error.status === 404) {
					setResult(null);
				} else {
					setFailed(true);
				}
			});
		return () => controller.abort();
	}, [id, language, preferred, weight, italic, expanded, failed, result]);
	if (failed) {
		return (
			<Feedback role="alert" retry={() => setFailed(false)}>
				Couldn’t load recommendations. Try again.
			</Feedback>
		);
	}
	if (result === undefined) {
		return <Feedback>Checking published fonts…</Feedback>;
	}
	if (!result) {
		return (
			<Feedback>
				No published pairings are available for this family yet.
			</Feedback>
		);
	}
	const position = result.body ? (choice ?? result.defaultRole) : 'heading';
	return (
		<Matches
			family={result}
			position={position}
			preview={preview}
			onPositionChange={(next) => {
				focus.current = undefined;
				remember(key, next);
				setChoice(next);
			}}
			linkProps={(other) => ({
				ref: (link: HTMLAnchorElement | null) => {
					if (link && focus.current === other) {
						focus.current = undefined;
						link.focus({ preventScroll: true });
						link.scrollIntoView({ block: 'center' });
					}
				},
				onClick: (event: React.MouseEvent) => {
					if (
						event.metaKey ||
						event.ctrlKey ||
						event.shiftKey ||
						event.altKey
					) {
						return;
					}
					remember(key, position, other);
				},
			})}
		/>
	);
}

export function Matches({
	family,
	position = family.defaultRole,
	onPositionChange,
	preview,
	linkProps,
}: {
	family: FontPairings;
	position?: Position;
	onPositionChange?: (position: Position) => void;
	preview?: string;
	linkProps?: (
		id: string,
	) => Pick<React.ComponentProps<typeof Link>, 'ref' | 'onClick'>;
}) {
	const { text, language, anchor, companions } =
		family[position] ?? family.heading;
	const matches = companions
		.filter(
			(face) =>
				!preview ||
				Boolean(face.coverage && covers(preview, css.parse(face.coverage))),
		)
		.slice(0, setSize);
	const role = position === 'heading' ? 'body' : 'heading';
	const label = role === 'heading' ? 'Heading fonts' : 'Body fonts';
	const canChoose = family.body && onPositionChange;

	return (
		<section className={s.section} aria-labelledby="companions">
			<div className={s.header}>
				<h2 id="companions">
					{label}
					{!canChoose && ` for ${family.name}`}
				</h2>
				{canChoose && (
					<div className={s.chooser}>
						<span>Use {family.name} for</span>
						<SegmentedField<Position>
							className={s.roleControl}
							aria-label={`Use ${family.name} for`}
							value={position}
							data={[
								{ value: 'heading', label: 'Headings' },
								{ value: 'body', label: 'Body text' },
							]}
							onChange={onPositionChange}
						/>
					</div>
				)}
			</div>
			{!matches.length || !anchor ? (
				<Feedback>
					No matches for this sample. Try another language or style in Preview.
				</Feedback>
			) : (
				<>
					<VisuallyHidden role="status">
						{family.name} {anchor.weight}
						{anchor.italic ? ' italic' : ''} · {label}:{' '}
						{matches.map((f) => f.name).join(', ')}
					</VisuallyHidden>
					<Faces faces={[anchor, ...matches]} />
					<div className={s.proofs} data-role={role}>
						{matches.map((other) => (
							<article key={other.id} aria-label={other.name}>
								<Specimen
									heading={position === 'heading' ? anchor : other}
									body={position === 'body' ? anchor : other}
									text={text}
									language={language}
								/>
								<div className={s.info}>
									<div>
										<h3>
											<Link
												{...linkProps?.(other.id)}
												to={`/fonts/${other.id}`}
											>
												{other.name} <IconArrowRight size={16} aria-hidden />
											</Link>
										</h3>
										<span>
											{other.classification &&
												`${formatFontLabel(other.classification)} · `}
											{other.weight}
											{other.italic ? ' italic' : ''}
										</span>
									</div>
									<ProjectAddButton
										displayName={other.name}
										familyId={other.id}
									/>
								</div>
							</article>
						))}
					</div>
				</>
			)}
		</section>
	);
}
