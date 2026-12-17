import { Anchor, Stack, Text, Title } from '@mantine/core';
import type { Meta, StoryObj } from '@storybook/react-vite';

const meta = {} satisfies Meta;
export default meta;
export const StartHere: StoryObj<typeof meta> = {
	render: () => (
		<Stack maw={720} gap="lg" miw={0} mx="auto" my="xl">
			<Text fw={600} c="var(--fs-action)">
				Fontsource design system
			</Text>
			<Title order={1}>Start with the type</Title>
			<Text>
				Keep the controls quiet, make the next action clear, and keep every task
				within reach on small screens.
			</Text>
			<Stack gap="xs">
				<Title order={2}>Find the right example</Title>
				<Text>
					Start in Components for a single control or Patterns for a group of
					controls that solve a task. Features show how they work with font
					data. Pages put them back in context.
				</Text>
				<Anchor target="_top" href="./?path=/story/foundations-theme--colors">
					Explore design tokens
				</Anchor>
				<Anchor
					target="_top"
					href="./?path=/story/foundations-theme--icons-and-focus"
				>
					Check keyboard focus and icon labels
				</Anchor>
			</Stack>
			<Stack gap="xs">
				<Title order={2}>Compare before changing</Title>
				<Anchor
					target="_top"
					href="./?path=/story/comparisons-sliders--all-sliders"
				>
					Sliders across browse, preview and export
				</Anchor>
				<Anchor
					target="_top"
					href="./?path=/story/comparisons-selectors--modes"
				>
					Mode and delivery controls
				</Anchor>
				<Anchor
					target="_top"
					href="./?path=/story/comparisons-patterns--typography"
				>
					Variable axes and OpenType features
				</Anchor>
				<Anchor
					target="_top"
					href="./?path=/story/comparisons-patterns--actions"
				>
					Copy and icon actions
				</Anchor>
				<Anchor
					target="_top"
					href="./?path=/story/comparisons-patterns--feedback-states"
				>
					Empty results and recovery
				</Anchor>
				<Anchor
					target="_top"
					href="./?path=/story/comparisons-selectors--export-settings"
				>
					Webfont and conversion settings
				</Anchor>
			</Stack>
			<Stack gap="xs">
				<Title order={2}>Try a page</Title>
				<Anchor
					target="_top"
					href="./?path=/story/pages-fontworkbench--variable"
				>
					Try a variable font in the workbench
				</Anchor>
				<Anchor target="_top" href="./?path=/story/pages-fontfamily--preview">
					Explore the family inspector
				</Anchor>
			</Stack>
			<Text>
				Use the toolbar to change the color scheme and viewport. Controls change
				the current example. Page stories assemble production components with
				local sample data. Search, uploads, processing and downloads do not
				contact live services.
			</Text>
		</Stack>
	),
};
