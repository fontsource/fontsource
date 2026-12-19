import { Portal, Transition } from '@mantine/core';
import { useReducedMotion } from '@mantine/hooks';
import { useEffect, useState } from 'react';

import { IconUp } from '@/components/icons/Up';
import { IconAction } from '@/design-system/controls/IconAction';
import classes from './ScrollToTop.module.css';

interface ScrollToTopProps {
	containerId: string;
	targetRef: React.RefObject<HTMLElement | null>;
}

const ScrollToTop = ({ containerId, targetRef }: ScrollToTopProps) => {
	const reducedMotion = useReducedMotion();
	const [showButton, setShowButton] = useState(false);

	useEffect(() => {
		const observer = new IntersectionObserver(
			([entry]) => {
				setShowButton(!entry.isIntersecting);
			},
			{ threshold: 0.5 },
		);

		const targetNode = targetRef.current;
		if (targetNode) {
			observer.observe(targetNode);
		}

		return () => {
			if (targetNode) {
				observer.unobserve(targetNode);
			}
		};
	}, [targetRef]);

	return (
		<Transition
			mounted={showButton}
			transition="fade-up"
			duration={reducedMotion ? 0 : 300}
			timingFunction="ease"
		>
			{(styles) => (
				<Portal target={containerId}>
					<IconAction
						style={styles}
						className={classes.button}
						label="Scroll to top"
						variant="filled"
						onClick={() =>
							window.scrollTo({
								top: 0,
								behavior: reducedMotion ? 'instant' : 'smooth',
							})
						}
						icon={<IconUp height={24} width={24} />}
					/>
				</Portal>
			)}
		</Transition>
	);
};

export { ScrollToTop };
