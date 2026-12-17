import { Button, Tabs } from '@mantine/core';
import { IconDownload } from '@tabler/icons-react';
import { Link } from 'react-router';

import { CopyCodeBlock } from '@/components/code/CopyCodeBlock';
import { PackageManagerCode } from '@/components/code/PackageManagerCode';
import { SegmentedField } from '@/design-system/controls/SegmentedField';
import { TaskTabs } from '@/design-system/patterns/TaskTabs';
import { useNavigationChoice } from '@/hooks/useNavigationChoice';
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
	const { searchParams, setNavigationChoice } = useNavigationChoice({
		view: 'files',
		method: 'package',
	});
	const method = searchParams.get('method') === 'cdn' ? 'cdn' : 'package';
	const view = searchParams.get('view') === 'website' ? 'website' : 'files';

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
				onChange={(value) => value && setNavigationChoice('view', value)}
			>
				<TaskTabs label="Font set output" files="files" setup="website" />
				<Tabs.Panel value="files" className={classes.download}>
					<p>
						Desktop fonts, web fonts, CSS, and licenses, organized by family.
					</p>
					<Button
						className={classes.downloadButton}
						leftSection={<IconDownload aria-hidden size={18} />}
						disabled={!outputsReady || zipBusy}
						onClick={downloadZip}
					>
						{zipBusy ? 'Preparing ZIP…' : 'Download ZIP'}
					</Button>
				</Tabs.Panel>
				<Tabs.Panel value="website" className={classes.website}>
					<div className={classes.deliveryHeading}>
						<p>
							{method === 'package'
								? 'Install the packages to serve the fonts with your app.'
								: 'Load the stylesheets from jsDelivr in your HTML.'}
						</p>
						<SegmentedField
							aria-label="Font delivery"
							value={method}
							onChange={(value) => setNavigationChoice('method', value)}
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
