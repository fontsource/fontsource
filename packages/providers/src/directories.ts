// Both upstreams store families under <root>/<family>/, including nested files.
export function familyDirectories(paths: readonly string[], roots: string[]) {
	const directories = new Map<string, Set<string>>();
	for (const path of paths) {
		const [root, family, file] = path.split('/', 3);
		if (!file || !roots.includes(root)) {
			continue;
		}
		const directory = `${root}/${family}`;
		const files = directories.get(directory) ?? new Set<string>();
		files.add(path);
		directories.set(directory, files);
	}
	return directories;
}
