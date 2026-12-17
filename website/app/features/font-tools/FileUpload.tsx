import '@mantine/dropzone/styles.css';

import { Dropzone } from '@mantine/dropzone';
import { IconPlus, IconUpload } from '@tabler/icons-react';

import classes from './FileUpload.module.css';
import { MAX_PROJECT_BYTES } from './model';

interface FileUploadProps {
	id: string;
	onDrop: (files: File[]) => void;
	onReject: () => void;
	disabled?: boolean;
	compact: boolean;
}

export function FileUpload({
	onDrop,
	onReject,
	disabled,
	compact,
	id,
}: FileUploadProps) {
	return (
		<Dropzone
			id={id}
			aria-disabled={disabled || undefined}
			onDrop={onDrop}
			onReject={onReject}
			maxSize={MAX_PROJECT_BYTES}
			accept={{
				'font/ttf': ['.ttf'],
				'font/otf': ['.otf'],
				'font/woff': ['.woff'],
				'font/woff2': ['.woff2'],
			}}
			disabled={disabled}
			inputProps={{ style: { display: 'none' } }}
			className={classes.dropzone}
			data-compact={compact || undefined}
			aria-describedby={compact ? undefined : 'tool-file-types'}
			role="button"
		>
			<div className={classes.picker}>
				{compact ? (
					<>
						<IconPlus aria-hidden size={17} /> Add files
					</>
				) : (
					<>
						<div>
							<Dropzone.Idle>
								<span className={classes.prompt}>
									<span className={classes.browse}>
										<IconUpload size={18} aria-hidden /> Choose font files
									</span>
									<span>or drop them here</span>
								</span>
							</Dropzone.Idle>
							<Dropzone.Accept>Drop to open your fonts</Dropzone.Accept>
							<Dropzone.Reject>Choose a supported font file</Dropzone.Reject>
						</div>
						<p aria-hidden="true" id="tool-file-types">
							TTF, OTF, WOFF or WOFF2 · 250 MB total
						</p>
					</>
				)}
			</div>
		</Dropzone>
	);
}
