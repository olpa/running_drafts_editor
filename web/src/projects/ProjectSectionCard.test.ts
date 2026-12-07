import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../shared/http.ts";
import type { AudioAssetSummary } from "../shared/project-types.ts";
import { createProjects, projectsKey, type Projects } from "./projects.ts";
import ProjectSectionCard from "./ProjectSectionCard.vue";
import SectionAudioPlayer from "./SectionAudioPlayer.vue";

const start = "2026-11-25T12:00:00Z";
const recent = "2026-11-25T12:00:15Z";
const old = "2026-11-25T12:01:00Z";
const asset: AudioAssetSummary = {
  id: "asset",
  createdAt: start,
  updatedAt: start,
  isSealed: false,
  sealReason: null,
  frameCount: 1,
  observedDurationMs: 1000,
  storedBytes: 100,
  mediaType: "audio/webm;codecs=opus",
};

function setup(initial = asset, sharedProjects?: Projects) {
  const unused = async () => {
    throw new Error("Unexpected request");
  };
  const getAudioAsset = vi.fn(async () => ({
    audioAsset: { ...initial, updatedAt: recent, frameCount: 2, observedDurationMs: 2000 },
    serverTime: "2026-11-25T12:01:15Z",
  }));
  const confirmEnded = vi.fn(async () => initial);
  const gateway = {
    renameProject: async () => {
      throw new Error("Unexpected Project rename");
    },
    deleteProject: vi.fn(unused),
    listProjects: vi.fn(unused),
    getProjectDetail: vi.fn(unused),
    getAudioAsset,
    confirmEnded,
    audioDownloadUrl: (id: string) => `/${id}/download`,
    resolvePlaybackUrl: unused,
    probePlayback: unused,
  };
  const projects =
    sharedProjects ??
    createProjects(gateway, undefined, { signInUrl: () => "/auth/login/provider" });
  const wrapper = mount(ProjectSectionCard, {
    props: { section: { id: "section", position: 0, audioAsset: initial }, serverTime: recent },
    global: { provide: { [projectsKey as symbol]: projects } },
    attachTo: document.body,
  });
  return { wrapper, gateway, projects };
}

describe("Project Section card", () => {
  it("leaves the player mounted and uses just the asset read on recheck", async () => {
    const { wrapper, gateway } = setup();
    const player = wrapper.getComponent(SectionAudioPlayer).element;
    await wrapper.get(".unfinished button").trigger("click");
    await flushPromises();
    expect(wrapper.getComponent(SectionAudioPlayer).element).toBe(player);
    expect(wrapper.get(".section-metadata").text()).toContain("0:02");
    expect(wrapper.get(".section-metadata").text()).toContain("Recording duration: 2 seconds");
    expect(wrapper.get(".section-metadata time").attributes("datetime")).toBe(start);
    expect(wrapper.get(".unfinished button").text()).toBe("Confirm recording has ended");
    expect(gateway.getAudioAsset).toHaveBeenCalledWith("asset");
    expect(gateway.listProjects).not.toHaveBeenCalled();
    expect(gateway.getProjectDetail).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("seals a zero-frame asset, announces it, and keeps focus on the card", async () => {
    const empty = { ...asset, frameCount: 0 };
    const { wrapper, gateway } = setup(empty);
    gateway.getAudioAsset
      .mockResolvedValueOnce({ audioAsset: empty, serverTime: old })
      .mockResolvedValueOnce({
        audioAsset: { ...empty, isSealed: true, sealReason: "user_resolved" },
        serverTime: old,
      });
    const button = wrapper.get(".unfinished").get("button");
    button.element.focus();
    await button.trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("No audio has been secured yet");
    expect(wrapper.get(".section-metadata time").attributes("datetime")).toBe(start);
    expect(wrapper.get(".section-metadata").text()).not.toContain("Recording duration");
    expect(wrapper.findComponent(SectionAudioPlayer).exists()).toBe(false);
    await wrapper.get(".unfinished button").trigger("click");
    await flushPromises();
    expect(gateway.confirmEnded).toHaveBeenCalledWith("asset", 0);
    expect(wrapper.attributes("data-seal-reason")).toBe("user_resolved");
    expect(wrapper.get('[role="status"]').text()).toBe("Recording sealed.");
    expect(document.activeElement).toBe(wrapper.get("h2").element);
    expect(wrapper.find("[data-testid=audio-download]").exists()).toBe(false);
    wrapper.unmount();
  });

  it.each(["completed", "interrupted", "user_resolved"] as const)(
    "shows the same download label for %s",
    async (sealReason) => {
      const { wrapper } = setup({ ...asset, isSealed: true, sealReason });
      expect(wrapper.attributes("data-seal-reason")).toBe(sealReason);
      const actions = wrapper.get('button[aria-label="Actions for Section 1"]');
      const download = wrapper.get("[data-testid=audio-download]");
      expect(download.isVisible()).toBe(false);
      await actions.trigger("click");
      expect(download.isVisible()).toBe(true);
      expect(download.text()).toBe("Download");
      expect(download.attributes("href")).toBe("/asset/download");
      await download.trigger("keydown", { key: "Escape" });
      expect(download.isVisible()).toBe(false);
      expect(actions.attributes("aria-expanded")).toBe("false");
      expect(wrapper.text()).not.toContain("Unfinished audio");
      wrapper.unmount();
    },
  );

  it("allows native downloads immediately and silently suppresses rapid repeats per Audio Asset", async () => {
    const sealed = { ...asset, isSealed: true, sealReason: "completed" } as const;
    const first = setup(sealed);
    const second = setup({ ...sealed, id: "another-asset" }, first.projects);
    const firstLink = first.wrapper.get("[data-testid=audio-download]").element;
    const secondLink = second.wrapper.get("[data-testid=audio-download]").element;
    const actions = first.wrapper.get('button[aria-label="Actions for Section 1"]');

    function allowsNativeDownload(
      link: Element,
      at: number,
      input: "pointer" | "keyboard" | "middle",
    ): boolean {
      // Enter on a native link dispatches a click with detail 0.
      const event = new MouseEvent(input === "middle" ? "auxclick" : "click", {
        bubbles: true,
        cancelable: true,
        button: input === "middle" ? 1 : 0,
        detail: input === "keyboard" ? 0 : 1,
      });
      Object.defineProperty(event, "timeStamp", { value: at });
      let allowed = false;
      link.addEventListener(
        event.type,
        () => {
          allowed = !event.defaultPrevented;
          event.preventDefault(); // Keep jsdom from attempting navigation.
        },
        { once: true },
      );
      link.dispatchEvent(event);
      return allowed;
    }

    await actions.trigger("click");
    expect(allowsNativeDownload(firstLink, 100, "pointer")).toBe(true);
    await flushPromises();
    expect(actions.attributes("aria-expanded")).toBe("false");
    await actions.trigger("click");
    expect(allowsNativeDownload(firstLink, 101, "pointer")).toBe(false);
    expect(allowsNativeDownload(firstLink, 200, "keyboard")).toBe(false);
    expect(allowsNativeDownload(firstLink, 300, "middle")).toBe(false);
    expect(allowsNativeDownload(secondLink, 400, "keyboard")).toBe(true);
    expect(allowsNativeDownload(firstLink, 599, "keyboard")).toBe(false);
    expect(actions.attributes("aria-expanded")).toBe("true");
    expect(allowsNativeDownload(firstLink, 600, "keyboard")).toBe(true);

    first.wrapper.unmount();
    second.wrapper.unmount();
  });

  it("keeps playback and download when lifecycle flags are missing", () => {
    const malformed = { ...asset };
    Reflect.deleteProperty(malformed, "isSealed");
    Reflect.deleteProperty(malformed, "frameCount");
    const { wrapper } = setup(malformed);
    expect(wrapper.text()).not.toContain("Unfinished audio");
    expect(wrapper.find("[data-testid=audio-download]").exists()).toBe(true);
    expect(wrapper.findComponent(SectionAudioPlayer).exists()).toBe(true);
    wrapper.unmount();
  });

  it("removes asset controls when a recheck returns not found", async () => {
    const { wrapper, gateway } = setup();
    gateway.getAudioAsset.mockRejectedValueOnce(new ApiError("GET", "/asset", 404));
    await wrapper.get(".unfinished button").trigger("click");
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toBe("This audio is no longer available");
    expect(wrapper.find("button").exists()).toBe(false);
    expect(wrapper.findComponent(SectionAudioPlayer).exists()).toBe(false);
    expect(wrapper.find("[data-testid=audio-download]").exists()).toBe(false);
    wrapper.unmount();
  });

  it("clears the recheck error after a successful retry", async () => {
    const { wrapper, gateway } = setup();
    gateway.getAudioAsset.mockRejectedValueOnce(new ApiError("GET", "/asset", 503));
    await wrapper.get(".unfinished button").trigger("click");
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toBe("Could not refresh this audio.");
    expect(wrapper.get(".unfinished button").text()).toBe("Retry refresh");
    await wrapper.get(".unfinished button").trigger("click");
    await flushPromises();
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(wrapper.get(".unfinished button").text()).toBe("Confirm recording has ended");
    wrapper.unmount();
  });

  it("keeps the confirmation error beside the same confirmation action", async () => {
    const { wrapper, gateway } = setup();
    gateway.confirmEnded.mockRejectedValueOnce(new ApiError("POST", "/asset/confirm-ended", 503));
    await wrapper.get(".unfinished button").trigger("click");
    await flushPromises();
    await wrapper.get(".unfinished button").trigger("click");
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toBe(
      "The server returned an error. Try confirming again.",
    );
    expect(wrapper.get(".unfinished button").text()).toBe("Confirm recording has ended");
    expect(gateway.getAudioAsset).toHaveBeenCalledOnce();
    wrapper.unmount();
  });

  it("keeps the card and offers an inline sign-in link", async () => {
    const { wrapper, gateway } = setup();
    gateway.getAudioAsset.mockRejectedValueOnce(new ApiError("GET", "/asset", 401));
    await wrapper.get(".unfinished button").trigger("click");
    await flushPromises();
    expect(wrapper.get("a").text()).toBe("Sign in");
    expect(wrapper.get("a").attributes("href")).toBe("/auth/login/provider");
    expect(wrapper.findComponent(SectionAudioPlayer).exists()).toBe(true);
    wrapper.unmount();
  });
});
