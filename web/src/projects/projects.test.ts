import { describe, expect, it } from "vitest";
import { ApiError } from "../shared/http.ts";
import type { ProjectsGateway, ProjectDetail } from "./gateway.ts";
import { createProjects, type ProjectsScheduler } from "./projects.ts";

const projectId = "project-a";
const detail: ProjectDetail = {
  id: projectId,
  title: "Canonical field notes",
  createdAt: "2026-10-26T10:00:00Z",
  updatedAt: "2026-10-26T10:01:00Z",
  serverTime: "now",
  document: { sections: [] },
};

const listItem = { ...detail, observedDurationMs: 0 };

function fakeGateway(overrides: Partial<ProjectsGateway> = {}): ProjectsGateway {
  return {
    renameSection: async () => {
      throw new Error("Unexpected section rename");
    },
    renameProject: async () => {
      throw new Error("Unexpected Project rename");
    },
    deleteProject: async () => {
      throw new Error("Unexpected Project deletion");
    },
    listProjects: async () => [listItem],
    getProjectDetail: async () => detail,
    getAudioAsset: async () => {
      throw new Error("Unexpected Audio Asset read");
    },
    confirmEnded: async () => {
      throw new Error("Unexpected confirmation");
    },
    audioDownloadUrl: (id) => `https://api.example.test/audio-assets/${id}/download`,
    resolvePlaybackUrl: async (id) => `https://api.example.test/audio-assets/${id}/snapshot`,
    probePlayback: async () => ({ status: 206, referenceId: null }),
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => (resolve = yes));
  return { promise, resolve };
}

describe("Projects module", () => {
  it("applies the canonical title by ID while preserving detail and list data", async () => {
    const renamed = { ...detail, title: "Canonical title", updatedAt: "later" };
    const other = { ...listItem, id: "another-project" };
    const projects = createProjects(
      fakeGateway({
        listProjects: async () => [other, listItem],
        renameProject: async () => renamed,
      }),
    );
    await Promise.all([projects.loadList(), projects.loadProject(projectId)]);
    const signal = new AbortController().signal;
    await expect(projects.renameProject(projectId, "  Canonical title  ", signal)).resolves.toBe(
      true,
    );
    expect(projects.list.value).toEqual({
      kind: "ready",
      value: [other, { ...listItem, title: renamed.title, updatedAt: renamed.updatedAt }],
    });
    expect(projects.detail.value).toEqual({ kind: "ready", value: renamed });
  });

  it("merges the canonical section title without replacing the audio snapshot", async () => {
    const section = {
      id: "section",
      position: 0,
      title: null,
      audioAsset: {
        id: "asset",
        createdAt: "now",
        updatedAt: "now",
        mediaType: "audio/webm;codecs=opus",
        isSealed: false,
        sealReason: null,
        frameCount: 2,
        observedDurationMs: 2000,
        storedBytes: 100,
      },
    };
    const projects = createProjects(
      fakeGateway({
        getProjectDetail: async () => ({ ...detail, document: { sections: [section] } }),
        renameSection: async () => ({
          ...section,
          title: "First Draft",
          audioAsset: { ...section.audioAsset, frameCount: 1 },
        }),
      }),
    );
    await projects.loadProject(projectId);
    await expect(
      projects.renameSection(projectId, section.id, " First Draft ", new AbortController().signal),
    ).resolves.toBe(true);
    expect(projects.detail.value).toEqual({
      kind: "ready",
      value: { ...detail, document: { sections: [{ ...section, title: "First Draft" }] } },
    });
  });

  it.each(["cancel", "account change"] as const)("ignores a response after %s", async (reason) => {
    const response = deferred<ProjectDetail>();
    const projects = createProjects(fakeGateway({ renameProject: () => response.promise }));
    await projects.loadProject(projectId);
    const request = new AbortController();
    const saving = projects.renameProject(projectId, "New title", request.signal);
    if (reason === "cancel") request.abort();
    else {
      projects.clear();
      await projects.loadProject(projectId);
    }
    response.resolve({ ...detail, title: "New title" });
    await expect(saving).resolves.toBe(false);
    expect(projects.detail.value).toEqual({ kind: "ready", value: detail });
  });

  it("loads collection and detail independently", async () => {
    const projects = createProjects(fakeGateway());
    await Promise.all([projects.loadList(), projects.loadProject(projectId)]);
    expect(projects.list.value).toEqual({ kind: "ready", value: [listItem] });
    expect(projects.detail.value).toEqual({ kind: "ready", value: detail });

    projects.clearDetail();
    expect(projects.detail.value).toEqual({ kind: "idle" });
    expect(projects.list.value.kind).toBe("ready");
  });

  it("drops pre-delete reads and starts usage refresh after commit", async () => {
    const deletion = deferred<void>();
    const staleDetail = deferred<ProjectDetail>();
    const usageRefresh = deferred<void>();
    let reads = 0;
    let refreshes = 0;
    const projects = createProjects(
      fakeGateway({
        deleteProject: () => deletion.promise,
        getProjectDetail: async () => (++reads === 1 ? detail : staleDetail.promise),
      }),
      undefined,
      {
        refreshUsage: () => {
          refreshes++;
          return usageRefresh.promise;
        },
      },
    );
    await Promise.all([projects.loadList(), projects.loadProject(projectId)]);
    const read = projects.loadProject(projectId);
    const result = projects.deleteProject(projectId);
    expect(projects.detail.value.kind).toBe("ready");
    expect(refreshes).toBe(0);
    deletion.resolve();
    await expect(result).resolves.toBe(true);
    expect(refreshes).toBe(1);
    expect(projects.list.value).toEqual({ kind: "ready", value: [] });
    staleDetail.resolve(detail);
    await read;
    expect(projects.detail.value).toEqual({ kind: "idle" });
    usageRefresh.resolve();
  });

  it("ignores a stale detail response after a newer request", async () => {
    const first = deferred<ProjectDetail>();
    const second = deferred<ProjectDetail>();
    const requests = [first, second];
    const projects = createProjects(
      fakeGateway({ getProjectDetail: () => requests.shift()!.promise }),
    );

    const stale = projects.loadProject("first");
    const current = projects.loadProject("second");
    first.resolve({ ...detail, id: "first" });
    second.resolve({ ...detail, id: "second" });
    await Promise.all([stale, current]);

    expect(projects.detail.value).toEqual({
      kind: "ready",
      value: { ...detail, id: "second" },
    });
  });

  for (const status of [400, 403, 404, 422]) {
    it(`maps backend Project rejection ${status} to the privacy-preserving not-found state`, async () => {
      const projects = createProjects(
        fakeGateway({
          getProjectDetail: async () => {
            throw new ApiError("GET", "/projects/opaque", status);
          },
        }),
      );
      await projects.loadProject("opaque");
      expect(projects.detail.value).toEqual({ kind: "notFound" });
    });
  }

  it("retries a failed list and discards a pending response when private state is cleared", async () => {
    const pending = deferred<(typeof listItem)[]>();
    let reads = 0;
    const projects = createProjects(
      fakeGateway({
        async listProjects() {
          if (++reads === 1) throw new ApiError("GET", "/projects", 503);
          if (reads === 2) return [listItem];
          return pending.promise;
        },
      }),
    );
    await projects.loadList();
    expect(projects.list.value).toEqual({ kind: "failure" });
    await projects.loadList();
    expect(projects.list.value).toEqual({ kind: "ready", value: [listItem] });
    const stale = projects.loadList();
    projects.clear();
    pending.resolve([listItem]);
    await stale;
    expect(projects.list.value).toEqual({ kind: "idle" });
  });

  it("delays the visible loading status", async () => {
    let showSlow!: () => void;
    const scheduler: ProjectsScheduler = {
      schedule(_delay, callback) {
        showSlow = callback;
        return () => undefined;
      },
    };
    const pending = deferred<never[]>();
    const projects = createProjects(
      fakeGateway({ listProjects: () => pending.promise }),
      scheduler,
    );
    const load = projects.loadList();
    expect(projects.list.value).toEqual({ kind: "loading", slow: false });
    showSlow();
    expect(projects.list.value).toEqual({ kind: "loading", slow: true });
    pending.resolve([]);
    await load;
    expect(projects.list.value).toEqual({ kind: "ready", value: [] });
  });
});
