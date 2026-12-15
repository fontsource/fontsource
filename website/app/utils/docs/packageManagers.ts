const packageManagers = [
	{ value: 'npm', command: (cmd: string) => `npm install ${cmd}` },
	{ value: 'yarn', command: (cmd: string) => `yarn add ${cmd}` },
	{ value: 'pnpm', command: (cmd: string) => `pnpm add ${cmd}` },
	{ value: 'bun', command: (cmd: string) => `bun add ${cmd}` },
];

export const packageManagerValues = packageManagers.map(
	(manager) => manager.value,
);

export const getPackageManagerCommands = (cmd: string, exact = false) =>
	packageManagers.map(({ command, value }) => ({
		value,
		command: command(exact ? `-E ${cmd}` : cmd),
	}));

export const getPackageManagerCommandBlock = (cmd: string) =>
	getPackageManagerCommands(cmd)
		.map(({ command }) => command)
		.join('\n');
