import type { Meta, StoryObj } from "@storybook/vue3-vite";
import CaptureScenarioWorkbench from "./CaptureScenarioWorkbench.vue";
const meta = {
  title: "Capture/Failures",
  component: CaptureScenarioWorkbench,
  parameters: { layout: "fullscreen" },
  argTypes: { scenarioKind: { control: false }, reviewMode: { control: false } },
  render: (args, context) => ({
    components: { CaptureScenarioWorkbench },
    setup: () => ({ args, reviewMode: context.globals.captureReviewMode }),
    template: `<CaptureScenarioWorkbench :key="reviewMode" v-bind="args" :review-mode="reviewMode" />`,
  }),
} satisfies Meta<typeof CaptureScenarioWorkbench>;
export default meta;
type Story = StoryObj<typeof meta>;
const interaction =
  "Production controls are inactive. Acknowledge may stop Problem sound; Replay restores the arranged state.";
export const RecorderFailure: Story = {
  args: {
    scenarioKind: "failure",
    initial: "The recorder will fail after Capture has produced audio.",
    play: "Stops Capture unexpectedly and recovers retained delivery through production modules.",
    inspect:
      "In Experience view, one error explains the microphone interruption and shows what was saved.",
    interaction,
  },
};
export const CaptureFinalizationFailure: Story = {
  args: {
    scenarioKind: "finalization",
    initial: "The first upload succeeds before the browser fails to collect the end.",
    play: "Saves one upload, then stops Capture and triggers the browser failure.",
    inspect:
      "In Experience view, check how much audio was saved and why there is nothing to retry.",
    interaction,
  },
};
export const AudioAssetSealingFailure: Story = {
  args: {
    scenarioKind: "sealing",
    initial: "The backend will fail the first sealing attempt.",
    play: "Runs a short Capture through Stop and the failed sealing request.",
    inspect:
      "In Experience view, the error shows what was saved. Use Retry finalization to finish.",
    interaction,
  },
};
