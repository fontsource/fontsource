import type { StyleValue } from '@glypht/core';
import { describe, expect, it } from 'vitest';

import { resolveFontFaces } from '../src/utils/faces';
import {
	extractStyleValue,
	findClosestWeight,
	formatAxisValue,
	formatSlantValue,
	formatStretchValue,
} from '../src/utils/style';
import {
	determineAxisKey,
	getVariableAxisKeys,
	selectVariableAxisKey,
} from '../src/utils/variable';

describe('extractStyleValue', () => {
	it('should return the number directly if the input is a number', () => {
		expect(extractStyleValue(1.5)).toBe(1.5);
	});

	it('should return the defaultValue if the input is an object', () => {
		const styleValue: StyleValue = {
			type: 'variable',
			value: { min: 100, defaultValue: 400, max: 900 },
		};
		expect(extractStyleValue(styleValue)).toBe(400);
	});
});

describe('variable axis helpers', () => {
	it('determineAxisKey follows Fontsource axis-key semantics', () => {
		expect(determineAxisKey({})).toBe('wght');
		expect(determineAxisKey({ XTRA: { min: 300, max: 700 } })).toBe('XTRA');
		expect(
			determineAxisKey({
				wght: { min: 100, max: 900 },
				wdth: { min: 75, max: 100 },
			}),
		).toBe('standard');
		expect(
			determineAxisKey({
				wght: { min: 100, max: 900 },
				XTRA: { min: 300, max: 700 },
			}),
		).toBe('full');
	});

	it('formats fixed and ranged axis values for CSS', () => {
		expect(formatAxisValue({ min: 400, max: 400 })).toBe('400');
		expect(formatAxisValue({ min: 100, max: 900 })).toBe('100 900');
		expect(formatStretchValue({ min: 100, max: 100 })).toBe('100%');
		expect(formatStretchValue({ min: 75, max: 125 })).toBe('75% 125%');
		expect(formatSlantValue({ min: -12, max: -12 })).toBe('12deg');
		expect(formatSlantValue({ min: -15, max: 0 })).toBe('0deg 15deg');
		expect(formatSlantValue({ min: 0, max: 15 })).toBe('-15deg 0deg');
		expect(formatSlantValue({ min: -10, max: 20 })).toBe('-20deg 10deg');
	});

	it('derives all published variable axis keys', () => {
		expect(
			getVariableAxisKeys({
				wght: { min: 100, max: 900 },
			}),
		).toEqual(['wght']);
		expect(
			getVariableAxisKeys({
				MONO: { min: 0, max: 1 },
			}),
		).toEqual(['MONO', 'full']);
		expect(
			getVariableAxisKeys({
				MONO: { min: 0, max: 1 },
				wght: { min: 100, max: 900 },
			}),
		).toEqual(['MONO', 'wght', 'full']);
		expect(
			getVariableAxisKeys({
				wght: { min: 100, max: 900 },
				slnt: { min: -15, max: 0 },
			}),
		).toEqual(['wght', 'slnt', 'standard']);
	});

	it('selects the smallest published axis key that satisfies active axes', () => {
		const variable = {
			MONO: { min: 0, max: 1 },
			wght: { min: 300, max: 700 },
			slnt: { min: -15, max: 0 },
		};

		expect(selectVariableAxisKey(variable, [])).toBe('full');
		expect(selectVariableAxisKey(variable, ['wght'])).toBe('wght');
		expect(selectVariableAxisKey(variable, ['wght', 'slnt'])).toBe('slnt');
		expect(selectVariableAxisKey(variable, ['wght', 'MONO'])).toBe('MONO');
		expect(selectVariableAxisKey(variable, ['wght', 'slnt', 'MONO'])).toBe(
			'full',
		);
	});

	it('prefers the heavier weight when both weights are equally close to the target', () => {
		expect(findClosestWeight([300, 500], 400)).toBe(500);
	});
});

describe('resolveFontFaces', () => {
	const inter = {
		id: 'inter',
		family: 'Inter',
		subsets: ['latin'],
		unicodeRange: { latin: 'U+0000-00FF' },
	};

	it('resolves static and variable configs into canonical face records', () => {
		expect({
			static: resolveFontFaces({
				...inter,
				weights: [400],
				styles: ['normal'],
				formats: ['woff2', 'woff'],
			}),
			variable: resolveFontFaces({
				...inter,
				weights: [],
				styles: ['italic'],
				formats: ['woff2'],
				variable: {
					wght: { min: 100, max: 900 },
					wdth: { min: 75, max: 100 },
					XTRA: { min: 300, max: 700 },
				},
			}),
		}).toMatchSnapshot();
	});

	it('maps width-aware axis keys to font-stretch values', () => {
		const [face] = resolveFontFaces(
			{
				...inter,
				weights: [],
				styles: ['normal'],
				formats: ['woff2'],
				variable: {
					wght: { min: 100, max: 900 },
					wdth: { min: 75, max: 100 },
				},
			},
			['standard'],
		);

		expect(face).toMatchObject({
			style: 'normal',
			stretch: '75% 100%',
			axisKey: 'standard',
		});
	});
});
