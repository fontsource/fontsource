import { ActionIcon, Button, Code, Group, Stack, Text } from '@mantine/core';
import type { Meta, StoryObj } from '@storybook/react-vite';
import {
	IconCopy,
	IconDownload,
	IconPlus,
	IconSearch,
	IconX,
} from '@tabler/icons-react';

import { guide } from './guide';

const meta = { ...guide, id: 'foundations-theme' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const IconsAndFocus: Story = {
	name: 'Icons and focus',
	render: () => (
		<Stack align="start" maw={660}>
			<Text>
				Give each icon button an accessible name that describes its action. Keep
				the glyph small inside a <Code>--fs-target-size</Code> (44 px) target.
			</Text>
			<Group>
				{[IconCopy, IconDownload, IconSearch, IconPlus, IconX].map(
					(Icon, i) => (
						<ActionIcon
							key={Icon.displayName}
							aria-label={['Copy', 'Download', 'Search', 'Add', 'Close'][i]}
							variant="subtle"
							size="var(--fs-target-size)"
						>
							<Icon size={18} />
						</ActionIcon>
					),
				)}
			</Group>
			<Text>
				Tab through the examples. Focus should stay visible in either theme and
				skip the disabled button. Use <Code>--fs-focus-ring</Code> on custom
				controls.
			</Text>
			<Group>
				<Button>Download</Button>
				<Button variant="light">Preview</Button>
				<Button variant="default">Cancel</Button>
				<Button disabled>Unavailable</Button>
			</Group>
		</Stack>
	),
};
