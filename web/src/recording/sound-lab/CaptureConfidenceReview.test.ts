import { flushPromises, mount } from "@vue/test-utils";
import { expect, it } from "vitest";
import CaptureConfidenceReview from "./CaptureConfidenceReview.vue";

async function review(example: "healthy" | "delay" | "recovery") {
  const view = mount(CaptureConfidenceReview, {
    props: { example, goal: "", expected: "", instructions: "" },
  });
  async function click(label: string) {
    const button = view.findAll("button").find((item) => item.text() === label);
    expect(button, label).toBeDefined();
    await button!.trigger("click");
    await flushPromises();
  }
  await flushPromises();
  await click("Record");
  expect(view.get("[data-testid=capture-message]").text()).toContain("Wait to speak");
  await click("Allow microphone");
  await click(
    example === "recovery" ? "Capture a sentence and confirm its upload" : "Capture a sentence",
  );
  return { view, click };
}

it("illustrates Pause, Resume and automatic close through the production modal", async () => {
  const { view, click } = await review("healthy");
  try {
    expect(view.get("[data-testid=secured-through]").text()).toContain("00:05");
    await click("Pause");
    expect(view.find("[data-testid=microphone-off]").exists()).toBe(true);
    const elapsed = view.get("[data-testid=elapsed]").text();
    await click("Wait while paused");
    expect(view.get("[data-testid=elapsed]").text()).toBe(elapsed);
    await click("Resume recording");
    expect(view.find("[data-testid=microphone-level]").exists()).toBe(true);
    await click("Stop recording");
    await click("Advance delivery");
    await click("Confirm sealing");
    expect(view.find("[data-testid=capture-modal]").exists()).toBe(false);
  } finally {
    view.unmount();
  }
});

it("illustrates delay and an advancing secured boundary after acknowledgement", async () => {
  const { view, click } = await review("delay");
  try {
    await click("Hold the next upload");
    await click("Wait for a retry");
    expect(view.get("[data-testid=capture-delay]").text()).toBe("Upload delayed. Retrying.");
    expect(view.find("[data-testid=microphone-level]").exists()).toBe(true);
    expect(view.get("[data-testid=secured-through]").text()).toContain("00:05");
    await view.get("[data-testid=cue-volume]").setValue("0");
    expect(view.findAll("button").some((button) => button.text() === "Stop alert sound")).toBe(
      false,
    );
    expect(view.find("[data-testid=capture-delay]").exists()).toBe(true);
    expect(view.get("[data-testid=secured-through]").text()).toContain("00:05");
    await click("Simulate server acknowledgement");
    expect(view.find("[data-testid=capture-delay]").exists()).toBe(false);
    expect(view.get("[data-testid=secured-through]").text()).toContain("00:10");
  } finally {
    view.unmount();
  }
});

it("illustrates hard stop while paused, upload recovery and manual sealing", async () => {
  const { view, click } = await review("recovery");
  try {
    await click("Hold the next upload");
    const reject = view
      .findAll("button")
      .find((button) => button.text() === "Reject the pending upload");
    expect(reject?.attributes("disabled")).toBeDefined();
    expect(view.get("#reject-upload-hint").text()).toContain("Pause");
    await click("Pause");
    expect(reject?.attributes("disabled")).toBeUndefined();
    await click("Reject the pending upload");
    expect(view.findAll("button").some((button) => button.text() === "Resume recording")).toBe(
      false,
    );
    await click("Upload pending audio");
    await click("Advance delivery");
    await click("Retry finalization");
    expect(view.find("[data-testid=capture-modal]").exists()).toBe(true);
    await click("Close");
    expect(view.find("[data-testid=capture-modal]").exists()).toBe(false);
  } finally {
    view.unmount();
  }
});
