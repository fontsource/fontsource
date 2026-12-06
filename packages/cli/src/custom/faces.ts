import type { Metadata } from '../types';

export const customFaces = ({
	weights,
	styles,
	variants,
}: Pick<Metadata, 'weights' | 'styles' | 'variants'>) => {
	const grid = weights.flatMap((weight) =>
		styles.map((style) => ({ weight, style })),
	);
	if (!variants) return grid;
	const faces = grid.filter(({ weight, style }) =>
		variants.some((face) => face.weight === weight && face.style === style),
	);
	if (
		!faces.length ||
		faces.length !== variants.length ||
		weights.some((weight) => !faces.some((face) => face.weight === weight)) ||
		styles.some((style) => !faces.some((face) => face.style === style))
	) {
		throw new Error(
			'Custom variants must be unique and match the declared weights and styles',
		);
	}
	return faces;
};
