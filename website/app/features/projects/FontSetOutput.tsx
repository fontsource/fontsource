import { Button, SegmentedControl, Tabs } from '@mantine/core';
import { IconDownload } from '@tabler/icons-react';
import { Link, useSearchParams } from 'react-router';

import { CopyCodeBlock } from '@/components/code/CopyCodeBlock';
import { PackageManagerCode } from '@/components/code/PackageManagerCode';
import classes from './CurrentProjectPage.module.css';
import type { ResolvedFontSetFamily } from './model';
import { getCdnStylesheetUrl, getFontSetUsageCSS } from './output';

export type ZipDownloadState = 'idle' | 'preparing' | 'success' | 'error';

export function FontSetOutput({
	items,
	outputsReady,
	downloadZip,
	zipDownloadState,
	zipProgress,
	zipError,
}: {
	items: ResolvedFontSetFamily[];
	outputsReady: boolean;
	downloadZip: () => void;
	zipDownloadState: ZipDownloadState;
	zipProgress: number;
	zipError?: string;
}) {
	const [searchParams, setSearchParams] = useSearchParams();
	const method = searchParams.get('method') === 'cdn' ? 'cdn' : 'package';
	const view = searchParams.get('view') === 'website' ? 'website' : 'files';
	const setNavigationChoice = (
		parameter: 'view' | 'method',
		value: string,
		defaultValue: string,
	) => {
		const next = new URLSearchParams(searchParams);
		if (value === defaultValue) {
			next.delete(parameter);
		} else {
			next.set(parameter, value);
		}
		setSearchParams(next, { preventScrollReset: true });
	};

	const zipBusy = zipDownloadState === 'preparing';
	const packageSpecs = items
		.map((item) => `${item.packageName}@${item.packageVersion}`)
		.join(' ');
	const imports = items
		.map((item) => `import "${item.packageName}";`)
		.join('\n');
	const cdnLinks = items
		.map(
			(item) => `<link rel="stylesheet" href="${getCdnStylesheetUrl(item)}" />`,
		)
		.join('\n');
	return (
		<>
			<Tabs
				value={view}
				onChange={(value) =>
					value && setNavigationChoice('view', value, 'files')
				}
			>
				<Tabs.List aria-label="Font set output">
					<Tabs.Tab value="files">Download files</Tabs.Tab>
					<Tabs.Tab value="website">Developer setup</Tabs.Tab>
				</Tabs.List>
				<Tabs.Panel value="files" className={classes.download}>
					<div>
						<h2>All your fonts, one ZIP</h2>
						<p>
							Complete desktop and web files, stylesheets, and licenses.
							Organized by family.
						</p>
					</div>
					<Button
						className={classes.downloadButton}
						leftSection={<IconDownload aria-hidden size={18} />}
						disabled={!outputsReady || zipBusy}
						onClick={downloadZip}
					>
						{zipBusy ? 'Preparing ZIP…' : 'Download all (.zip)'}
					</Button>
				</Tabs.Panel>
				<Tabs.Panel value="website" className={classes.website}>
					<div className={classes.deliveryHeading}>
						<div>
							<h2>Use your fonts</h2>
							<p>
								{method === 'package'
									? 'Install the packages to serve the fonts with your app.'
									: 'Load the stylesheets from jsDelivr in your HTML.'}
							</p>
						</div>
						<SegmentedControl
							aria-label="Font delivery"
							value={method}
							onChange={(value) =>
								setNavigationChoice('method', value, 'package')
							}
							data={[
								{ label: 'Packages', value: 'package' },
								{ label: 'CDN', value: 'cdn' },
							]}
						/>
					</div>
					{outputsReady && (
						<div className={classes.codeStack}>
							{method === 'package' ? (
								<>
									<PackageManagerCode cmd={packageSpecs} exact />
									<CopyCodeBlock
										label="Import fonts"
										description="Import these stylesheets once in your app’s entry file."
										code={imports}
										language="js"
										scrollable
									/>
									<Link to="/docs/getting-started/install">
										Installation guide
									</Link>
								</>
							) : (
								<CopyCodeBlock
									label="Link stylesheets"
									description={
										<>
											Add these links inside your HTML <code>&lt;head&gt;</code>
											.
										</>
									}
									code={cdnLinks}
									language="html"
									scrollable
								/>
							)}
							<CopyCodeBlock
								label="Apply the fonts"
								description="Use these classes on your elements, or copy a font-family declaration into your existing CSS."
								code={getFontSetUsageCSS(items)}
								language="css"
								scrollable
							/>
						</div>
					)}
				</Tabs.Panel>
			</Tabs>

			{zipDownloadState !== 'idle' && (
				<p role="status" className={classes.feedback}>
					{zipBusy
						? `Preparing ${zipProgress} of ${items.length} fonts…`
						: zipDownloadState === 'success'
							? 'Font set download started.'
							: zipError}
				</p>
			)}
		</>
	);
}
