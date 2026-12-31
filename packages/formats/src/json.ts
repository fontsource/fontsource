// Keep unvalidated JSON unknown even when parsing and validation are separate.
export const parseJson: (text: string) => unknown = JSON.parse;
