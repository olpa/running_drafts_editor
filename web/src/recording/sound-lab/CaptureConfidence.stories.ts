import type { Meta, StoryObj } from "@storybook/vue3-vite";
import CaptureConfidenceReview from "./CaptureConfidenceReview.vue";

const meta = {
  title: "Capture/Recording confidence",
  component: CaptureConfidenceReview,
  parameters: { layout: "fullscreen" },
  argTypes: {
    example: { control: false },
    goal: { control: false },
    expected: { control: false },
    instructions: { control: false },
  },
} satisfies Meta<typeof CaptureConfidenceReview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const StorageSoftLimitToHardStop: Story = {
  args: {
    example: "storage",
    goal: "Follow a recording from normal uploads through a storage warning and a backend stop.",
    expected:
      "Capture continues at the soft limit. When the backend rejects the next upload, Capture stops, the saved timestamp holds, and recovery actions appear.",
    instructions:
      "Click Record, Allow microphone, and Capture a sentence. Capture until the soft limit, then fill storage and send the next upload. To try recovery, free up simulated storage, use the upload action, advance delivery until the remaining audio is saved, and confirm sealing. You can also try discarding the unsaved audio.",
  },
};

export const StartPauseResumeAndStop: Story = {
  args: {
    example: "healthy",
    goal: "Try taking a break and continuing the same recording.",
    expected:
      "Pause replaces the waveform with a warning and freezes the timer. Resume brings the waveform back. After Stop, the modal closes when finalization succeeds.",
    instructions:
      "Click Record and allow microphone access in the simulation. Capture a sentence, then use Pause and Resume. Capture a little more, stop, advance delivery, and confirm sealing.",
  },
};

export const DeliveryFallsBehindAndRecovers: Story = {
  name: "Upload Delay While Recording",
  args: {
    example: "delay",
    goal: "See what happens when an upload is slow and you can keep speaking.",
    expected:
      "The waveform stays live and a retry message appears. The secured timestamp holds until the server confirms the upload, then advances and the message clears.",
    instructions:
      "Click Record, allow the simulated microphone, and capture a sentence. Click Hold the next upload, Wait for a retry, then Simulate server acknowledgement.",
  },
};

export const UnexpectedStopAndRecovery: Story = {
  name: "Unexpected Stop: Upload or Discard Pending Audio",
  args: {
    example: "recovery",
    goal: "See what you can keep when an upload rejection ends a recording.",
    expected:
      "Resume disappears and the modal stays open. The timestamp shows what’s already secured. Retry upload of unsaved audio to save the rest, or discard the audio still in this tab.",
    instructions:
      "Click Record, allow the simulated microphone, and capture a sentence. Hold the next upload, pause, and reject the upload. Try Retry upload of unsaved audio or Discard unsaved end of recording. If you upload, click Advance delivery and Retry finalization.",
  },
};
