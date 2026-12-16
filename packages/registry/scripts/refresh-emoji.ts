import { refreshGoogleEmoji } from '../src/providers/google-emoji.ts';

const [repo, root] = process.argv.slice(2);
if (!repo || !root) {
	throw new Error('Specify Google Fonts checkout and registry directory');
}
await refreshGoogleEmoji(repo, root);
