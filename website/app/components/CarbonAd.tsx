import type { BoxProps } from '@mantine/core';
import { Box } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import clsx from 'clsx';
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import Balancer from 'react-wrap-balancer';

import classes from './CarbonAd.module.css';

type CarbonWindow = typeof window & {
	_carbonads?: { refresh: () => void };
};

// Carbon inserts ads beside its script asynchronously. Keep the host connected
// across route changes so pending responses always have an insertion point.
let carbonHost: HTMLSpanElement | undefined;

function createCarbonHost() {
	const host = document.createElement('span');
	// Carbon's refresh removes #carbonads but can't cancel a pending response.
	// Overlapping responses add numbered siblings that survive later refreshes.
	new MutationObserver((records) => {
		for (const { addedNodes } of records) {
			for (const node of addedNodes) {
				if (node instanceof Element && /^carbonads_\d+$/.test(node.id)) {
					node.remove();
				}
			}
		}
	}).observe(host, { childList: true });
	return host;
}

interface CarbonAdProps extends BoxProps {
	layout?: 'vertical' | 'horizontal';
	slotClassName?: string;
	refreshKey?: string;
}

export const CarbonAd = ({
	layout = 'vertical',
	className,
	slotClassName,
	refreshKey,
	...props
}: CarbonAdProps) => {
	const { pathname } = useLocation();
	const placement = refreshKey ?? pathname;
	const mountRef = useRef<HTMLSpanElement>(null);
	const desktop = useMediaQuery('(min-width: 1201px)');
	const shouldLoad = !slotClassName || desktop;

	// biome-ignore lint/correctness/useExhaustiveDependencies: Refresh only when the ad placement changes.
	useEffect(() => {
		if (!shouldLoad) {
			return;
		}
		carbonHost ??= createCarbonHost();
		const host = carbonHost;
		host.hidden = false;
		mountRef.current?.appendChild(host);

		const carbon = (window as CarbonWindow)._carbonads;
		if (carbon) {
			carbon.refresh();
		} else if (!host.querySelector('#_carbonads_js')) {
			const script = document.createElement('script');
			script.src =
				'//cdn.carbonads.com/carbon.js?serve=CEAI42QN&placement=fontsourceorg';
			script.id = '_carbonads_js';
			script.async = true;
			script.onerror = () => script.remove();
			host.appendChild(script);
		}

		return () => {
			host.hidden = true;
			document.body.appendChild(host);
		};
	}, [placement, shouldLoad]);

	const ad = (
		<Box
			{...props}
			className={clsx(classes.wrapper, className)}
			data-layout={layout}
		>
			{layout === 'vertical' ? (
				<Balancer>
					<span ref={mountRef} />
				</Balancer>
			) : (
				<span ref={mountRef} />
			)}
		</Box>
	);

	return slotClassName ? (
		<aside
			className={clsx(classes.slot, slotClassName)}
			data-layout={layout}
			aria-label="Advertisement"
		>
			{ad}
		</aside>
	) : (
		ad
	);
};
