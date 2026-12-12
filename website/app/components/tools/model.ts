export interface CharacterSelection {
	mode: 'all' | 'subsets' | 'text';
	subsets: string[];
	text: string;
}

export function characterSelectionError(selection: CharacterSelection) {
	if (selection.mode === 'text' && !selection.text.trim()) {
		return 'Enter the text you want to keep.';
	}
	if (selection.mode === 'subsets' && !selection.subsets.length) {
		return 'Choose at least one character set.';
	}
}
