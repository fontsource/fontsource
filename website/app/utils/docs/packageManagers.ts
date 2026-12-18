const packageManagers = {
	npm: 'npm install',
	yarn: 'yarn add',
	pnpm: 'pnpm add',
	bun: 'bun add',
};

export const packageManagerValues = Object.keys(packageManagers);

export const getPackageManagerCommands = (cmd: string, exact = false) =>
	Object.entries(packageManagers).map(([value, prefix]) => ({
		value,
		command: `${prefix} ${exact ? '-E ' : ''}${cmd}`,
	}));

export const getPackageManagerCommandBlock = (cmd: string) =>
	getPackageManagerCommands(cmd)
		.map(({ command }) => command)
		.join('\n');
