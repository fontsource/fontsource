import { Stack, Text } from '@mantine/core';
import { IconExternalLink } from '@tabler/icons-react';
import type * as PageTree from 'fumadocs-core/page-tree';
import { findPath } from 'fumadocs-core/page-tree';
import {
	deserializePageTree,
	type SerializedPageTree,
} from 'fumadocs-core/source/client';
import { useEffect, useMemo, useRef } from 'react';
import { Link, useLocation, useRouteLoaderData } from 'react-router';

import { firstInternalPageUrl } from '@/utils/docs/navigation';
import classes from './LeftSidebar.module.css';
import { MethodBadge } from './MethodBadge';

type Endpoints = Record<string, { method: string; label: string }>;

interface LayoutData {
	pageTree: SerializedPageTree;
	endpoints: Endpoints;
}

interface LeftSidebarProps {
	tree?: PageTree.Root;
	endpoints?: Endpoints;
	toggle?: () => void;
}

const nodeKey = (node: PageTree.Node) =>
	node.$id ??
	(node.type === 'page'
		? node.url
		: `${node.type}-${String(node.name ?? node.type)}`);

const normalizePathname = (pathname: string) =>
	pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;

const containsCurrentPage = (folder: PageTree.Folder, currentPath: string) =>
	findPath(
		[folder],
		(node) => node.type === 'page' && node.url === currentPath,
		{ includeSeparator: false },
	) !== null;

const activeRootFolder = (tree: PageTree.Root, currentPath: string) => {
	return tree.children.find(
		(node): node is PageTree.Folder =>
			node.type === 'folder' && containsCurrentPage(node, currentPath),
	);
};

const PageLink = ({
	node,
	className,
	active = false,
	iconClassName,
	endpoint,
	toggle,
}: {
	node: PageTree.Item;
	className: string;
	active?: boolean;
	iconClassName?: string;
	endpoint?: Endpoints[string];
	toggle?: () => void;
}) => {
	const content = (
		<>
			{endpoint && <MethodBadge method={endpoint.method} />}
			<span>{endpoint?.label ?? node.name}</span>
			{node.external && (
				<IconExternalLink className={iconClassName} size={14} stroke={1.8} />
			)}
		</>
	);

	if (node.external) {
		return (
			<a className={className} href={node.url} target="_blank" rel="noreferrer">
				{content}
			</a>
		);
	}

	return (
		<Link
			className={className}
			to={node.url}
			prefetch="intent"
			aria-current={active ? 'page' : undefined}
			onClick={toggle}
		>
			{content}
		</Link>
	);
};

// The generated reference starts with All Endpoints, followed by one
// separator per group. Keep the directory link and the current group only.
function referenceLinks(nodes: PageTree.Node[], currentPath: string) {
	const directory = nodes.slice(0, 1);
	const current = nodes.findIndex(
		(node) => node.type === 'page' && node.url === currentPath,
	);
	if (current < 1) {
		return directory;
	}

	let start = current;
	while (start > 1 && nodes[start].type !== 'separator') {
		start--;
	}
	let end = current + 1;
	while (end < nodes.length && nodes[end].type !== 'separator') {
		end++;
	}
	return directory.concat(nodes.slice(start, end));
}

interface SidebarNodesProps {
	endpoints: Endpoints;
	nodes: PageTree.Node[];
	currentPath: string;
	toggle?: () => void;
}

const SidebarNodes = ({
	endpoints,
	nodes,
	currentPath,
	toggle,
}: SidebarNodesProps) => (
	<>
		{nodes.map((node) => {
			switch (node.type) {
				case 'separator':
					return (
						<Text
							component="div"
							className={classes.separator}
							key={nodeKey(node)}
						>
							{node.name}
						</Text>
					);
				case 'page':
					return (
						<PageLink
							key={node.$id ?? node.url}
							node={node}
							className={classes.page}
							endpoint={endpoints[node.url]}
							active={currentPath === node.url}
							toggle={toggle}
						/>
					);
				case 'folder': {
					if (firstInternalPageUrl(node) === '/docs/api/reference') {
						return (
							<SidebarNodes
								key={nodeKey(node)}
								endpoints={endpoints}
								nodes={referenceLinks(node.children, currentPath)}
								currentPath={currentPath}
								toggle={toggle}
							/>
						);
					}
					return (
						<Stack className={classes.folder} gap={3} key={nodeKey(node)}>
							<Text component="div" className={classes.folderTitle}>
								{node.name}
							</Text>
							<SidebarNodes
								endpoints={endpoints}
								nodes={node.children}
								currentPath={currentPath}
								toggle={toggle}
							/>
						</Stack>
					);
				}
				default:
					return null;
			}
		})}
	</>
);

const RootSection = ({
	node,
	currentPath,
	toggle,
}: {
	node: PageTree.Node;
	currentPath: string;
	toggle?: () => void;
}) => {
	switch (node.type) {
		case 'page':
			return (
				<PageLink
					node={node}
					className={classes.rootSection}
					active={currentPath === node.url}
					iconClassName={classes.rootSectionIcon}
					toggle={toggle}
				/>
			);
		case 'folder': {
			const url = firstInternalPageUrl(node);
			if (!url) {
				return null;
			}

			const active = containsCurrentPage(node, currentPath);

			return (
				<Link
					className={classes.rootSection}
					to={url}
					prefetch="intent"
					aria-current={active ? 'location' : undefined}
					onClick={toggle}
				>
					<span>{node.name}</span>
				</Link>
			);
		}
		default:
			return null;
	}
};

const LeftSidebar = ({ tree, toggle, endpoints }: LeftSidebarProps) => {
	const layout = useRouteLoaderData<LayoutData>('routes/docs');
	const serialized = layout?.pageTree;
	const pageTree = useMemo(() => {
		if (tree) {
			return tree;
		}
		return serialized ? deserializePageTree(serialized) : undefined;
	}, [serialized, tree]);
	const location = useLocation();
	const nav = useRef<HTMLElement>(null);
	useEffect(() => {
		const container = nav.current;
		const active = container?.querySelector('[aria-current="page"]');
		if (!container || !active || !location.pathname.startsWith('/docs/api/')) {
			return;
		}
		const bounds = container.getBoundingClientRect();
		const item = active.getBoundingClientRect();
		if (item.top < bounds.top + 12 || item.bottom > bounds.bottom - 12) {
			container.scrollTop += item.top - bounds.top - bounds.height / 2;
		}
	}, [location.pathname]);

	if (!pageTree) {
		return null;
	}

	const currentPath = normalizePathname(location.pathname);
	const activeFolder = activeRootFolder(pageTree, currentPath);

	return (
		<nav ref={nav} className={classes.wrapper} aria-label="Documentation">
			<Stack className={classes.rootSections} gap={1}>
				{pageTree.children.map((node) => (
					<RootSection
						key={nodeKey(node)}
						node={node}
						currentPath={currentPath}
						toggle={toggle}
					/>
				))}
			</Stack>
			{activeFolder && (
				<Stack className={classes.activeSection} gap={3}>
					<SidebarNodes
						nodes={activeFolder.children}
						endpoints={endpoints ?? layout?.endpoints ?? {}}
						currentPath={currentPath}
						toggle={toggle}
					/>
				</Stack>
			)}
		</nav>
	);
};

export { LeftSidebar };
