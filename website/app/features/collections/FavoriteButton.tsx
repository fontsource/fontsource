import { useValue } from '@legendapp/state/react';
import { useReducedMotion } from '@mantine/hooks';
import { IconHeart } from '@tabler/icons-react';
import { useState } from 'react';

import { IconAction } from '@/design-system/controls/IconAction';
import type { FontSummary } from '@/utils/font-summary';
import { useCollectionsStore } from './CollectionsProvider';
import classes from './FavoriteButton.module.css';

const FavoriteButton = ({ font }: { font: FontSummary }) => {
	const store = useCollectionsStore();
	const reducedMotion = useReducedMotion();
	const [animateFavorite, setAnimateFavorite] = useState(false);
	const ready = useValue(store.ready$);
	const favoritesId = useValue(store.getFavoritesCollectionId);
	const favorite = useValue(() => store.hasFont(favoritesId, font.id));
	const label = `${favorite ? 'Remove' : 'Add'} ${font.family} ${favorite ? 'from' : 'to'} Favorites`;

	const handleClick = () => {
		if (favorite) {
			setAnimateFavorite(false);
			store.removeFontFromCollection(favoritesId, font.id);
		} else {
			if (!reducedMotion) {
				setAnimateFavorite(true);
			}
			store.addFontToCollection(favoritesId, font);
		}
	};

	return (
		<IconAction
			label={`Favorite ${font.family}`}
			tooltip={label}
			aria-pressed={favorite}
			color="purple.0"
			data-m:click={`favorite=${favorite ? 'remove' : 'add'};font=${font.id}`}
			disabled={!ready}
			onClick={handleClick}
			variant="transparent"
			icon={
				<span
					className={classes.icon}
					data-animate={animateFavorite || undefined}
					onAnimationEnd={() => setAnimateFavorite(false)}
				>
					<IconHeart
						aria-hidden="true"
						fill={favorite ? 'currentColor' : 'none'}
						size={20}
					/>
				</span>
			}
		/>
	);
};

export { FavoriteButton };
