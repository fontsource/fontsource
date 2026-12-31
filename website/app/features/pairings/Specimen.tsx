import type { FontPairings } from '@fontsource-utils/formats/pairings';

import { pairingOptions } from './api';
import s from './Recommendations.module.css';

type Face = FontPairings['heading']['companions'][number];
const alias = (face: Face) =>
	`Pair ${face.id}${face.variable ? ' Variable' : ''}`;
export function Faces({ faces }: { faces: Face[] }) {
	const origin = pairingOptions.baseUrl ?? 'https://cdn.fontsource.org';
	const rules = faces.flatMap((face) =>
		face.files.map(({ file, range }) => {
			const tag = `${face.id + (face.variable ? ':vf' : '')}@${face.version}`;
			const filename = file.startsWith(`${face.id}-`)
				? file.slice(face.id.length + 1)
				: file;
			return `@font-face {
  font-family: "${alias(face)}";
  font-weight: ${face.weight};
  font-style: ${face.italic ? 'italic' : 'normal'};
  font-display: swap;
  src: url("${origin}/fonts/${tag}/${filename}") format("woff2");
  unicode-range: ${range};
}`;
		}),
	);
	return <style>{rules.join('\n')}</style>;
}
export function Specimen({
	heading,
	body,
	text,
	language,
}: {
	heading: Face;
	body: Face;
	text: FontPairings['heading']['text'];
	language: string;
}) {
	return (
		<div className={s.specimen}>
			{[heading, body].map((face, index) => {
				const role = index === 0 ? 'heading' : 'body';
				const lang =
					language === 'ar-en'
						? index === 0
							? 'ar'
							: 'en'
						: language.replaceAll('_', '-');
				const fallback =
					face.classification === 'monospace'
						? 'monospace'
						: face.classification === 'serif' ||
								face.classification === 'slab-serif'
							? 'serif'
							: 'sans-serif';
				return (
					<div
						key={face.id}
						className={s[role]}
						lang={lang}
						dir="auto"
						style={{
							fontFamily: `"${alias(face)}", ${fallback}`,
							fontWeight: face.weight,
							fontStyle: face.italic ? 'italic' : 'normal',
							lineHeight: index === 0 ? (language === 'ar' ? 1.5 : 1.1) : 1.6,
							letterSpacing: 0,
						}}
					>
						{text[role]}
					</div>
				);
			})}
		</div>
	);
}
