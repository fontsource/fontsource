import { ActionIcon, Portal, Transition } from '@mantine/core';

import { IconUp } from '../icons/Up';
import classes from './ScrollToTop.module.css';

interface ScrollToTopProps {
	containerId: string;
	visible: boolean;
}

const scrollUp = () => {
	window.scrollTo({
		top: 0,
		behavior: 'smooth',
	});
};

const ScrollToTop = ({ containerId, visible }: ScrollToTopProps) => {
	return (
		<Transition
			mounted={visible}
			transition="fade-up"
			duration={300}
			timingFunction="ease"
		>
			{(styles) => (
				<Portal target={containerId}>
					<ActionIcon
						style={styles}
						className={classes.button}
						onClick={scrollUp}
						aria-label="Scroll to top"
					>
						<IconUp height={24} width={24} />
					</ActionIcon>
				</Portal>
			)}
		</Transition>
	);
};

export { ScrollToTop };
