import { computed, inject, shallowRef, type InjectionKey, type Ref } from "vue";
import { ApiError } from "../shared/http.ts";
import type { AudioAssetRead, ProjectDetail, ProjectListItem, ProjectsGateway } from "./gateway.ts";
import { createAssetResolution } from "./asset-resolution.ts";
import { createSectionPlayback, type SectionPlayback } from "./section-playback.ts";

export type ProjectLoad<T> =
  | { kind: "idle" }
  | { kind: "loading"; slow: boolean }
  | { kind: "ready"; value: T }
  | { kind: "notFound" }
  | { kind: "failure" };

export interface ProjectsScheduler {
  schedule(delayMs: number, callback: () => void): () => void;
}

/** Authenticated Project collection and complete Project-detail data. */
export interface Projects {
  readonly list: Readonly<Ref<ProjectLoad<readonly ProjectListItem[]>>>;
  readonly detail: Readonly<Ref<ProjectLoad<ProjectDetail>>>;
  loadList(): Promise<void>;
  loadProject(projectId: string): Promise<void>;
  authorizeWrite(): boolean;
  deleteProject(projectId: string): Promise<boolean>;
  renameProject(projectId: string, title: string, signal: AbortSignal): Promise<boolean>;
  renameSection(
    projectId: string,
    sectionId: string,
    title: string,
    signal: AbortSignal,
  ): Promise<boolean>;
  clearDetail(): void;
  /** Forget all Account-owned data, for example when the Account signs out. */
  clear(): void;
  audioDownloadUrl(audioAssetId: string): string;
  allowAudioDownload(audioAssetId: string, activatedAt: number): boolean;
  createAssetResolution: (initial: AudioAssetRead) => ReturnType<typeof createAssetResolution>;
  signInUrl(): string | undefined;
  /** Create page-local playback state for one mounted Section. */
  createPlayback(audioAssetId: string): SectionPlayback;
}

const downloadCooldownMs = 500;

const browserScheduler: ProjectsScheduler = {
  schedule(delayMs, callback) {
    const timer = window.setTimeout(callback, delayMs);
    return () => window.clearTimeout(timer);
  },
};

export function createProjects(
  gateway: ProjectsGateway,
  scheduler: ProjectsScheduler = browserScheduler,
  options: {
    authorizeWrite?: () => boolean;
    refreshUsage?: () => Promise<void>;
    signInUrl?: () => string | undefined;
    signInAgain?: () => void;
    logPlayback?: (entry: Record<string, unknown>) => void;
  } = {},
): Projects {
  const list = shallowRef<ProjectLoad<readonly ProjectListItem[]>>({ kind: "idle" });
  const detail = shallowRef<ProjectLoad<ProjectDetail>>({ kind: "idle" });
  const lastDownloadActivation = new Map<string, number>();
  let accountGeneration = 0;
  let requestedProjectId: string | undefined;
  let listGeneration = 0;
  let detailGeneration = 0;

  async function load<T>(
    generation: number,
    currentGeneration: () => number,
    target: Ref<ProjectLoad<T>>,
    fetch: () => Promise<T>,
    notFound: (error: unknown) => boolean,
    keepVisible = false,
  ): Promise<void> {
    if (!keepVisible) target.value = { kind: "loading", slow: false };
    const cancelSlow = scheduler.schedule(1_000, () => {
      if (generation === currentGeneration() && target.value.kind === "loading") {
        target.value = { kind: "loading", slow: true };
      }
    });
    try {
      const value = await fetch();
      if (generation === currentGeneration()) target.value = { kind: "ready", value };
    } catch (error) {
      if (generation !== currentGeneration()) return;
      target.value = notFound(error) ? { kind: "notFound" } : { kind: "failure" };
    } finally {
      cancelSlow();
    }
  }

  return {
    list: computed(() => list.value),
    detail: computed(() => detail.value),
    loadList() {
      const generation = ++listGeneration;
      return load(
        generation,
        () => listGeneration,
        list,
        () => gateway.listProjects(),
        () => false,
      );
    },
    loadProject(projectId) {
      requestedProjectId = projectId;
      const generation = ++detailGeneration;
      return load(
        generation,
        () => detailGeneration,
        detail,
        () => gateway.getProjectDetail(projectId),
        projectMissing,
        detail.value.kind === "ready" && detail.value.value.id === projectId,
      );
    },
    authorizeWrite: () => options.authorizeWrite?.() ?? true,
    async renameProject(projectId, title, signal) {
      const generation = accountGeneration;
      const summary = await gateway.renameProject(projectId, title, signal);
      if (signal.aborted || generation !== accountGeneration || summary.id !== projectId)
        return false;

      const update = { title: summary.title, updatedAt: summary.updatedAt };
      if (detail.value.kind === "ready" && detail.value.value.id === projectId) {
        detail.value = { kind: "ready", value: { ...detail.value.value, ...update } };
      }
      if (list.value.kind === "ready") {
        list.value = {
          kind: "ready",
          value: list.value.value.map((item) =>
            item.id === projectId ? { ...item, ...update } : item,
          ),
        };
      }
      return true;
    },
    async renameSection(projectId, sectionId, title, signal) {
      const generation = accountGeneration;
      const section = await gateway.renameSection(projectId, sectionId, title, signal);
      const current = detail.value;
      const savedTitle = section.title;
      if (
        signal.aborted ||
        generation !== accountGeneration ||
        section.id !== sectionId ||
        savedTitle == null ||
        current.kind !== "ready" ||
        current.value.id !== projectId ||
        !current.value.document.sections.some(({ id }) => id === sectionId)
      )
        return false;

      // A project read started before the rename may still hold the old title.
      detailGeneration++;
      detail.value = {
        kind: "ready",
        value: {
          ...current.value,
          document: {
            ...current.value.document,
            sections: current.value.document.sections.map((item) =>
              item.id === sectionId ? { ...item, title: savedTitle } : item,
            ),
          },
        },
      };
      return true;
    },
    async deleteProject(projectId) {
      const generation = accountGeneration;
      await gateway.deleteProject(projectId);
      if (generation !== accountGeneration) return false;

      // Reads started before the delete can still return a pre-delete snapshot.
      listGeneration++;
      if (list.value.kind === "ready") {
        list.value = {
          kind: "ready",
          value: list.value.value.filter(({ id }) => id !== projectId),
        };
      } else {
        list.value = { kind: "idle" };
      }
      if (requestedProjectId === projectId) {
        detailGeneration++;
        detail.value = { kind: "idle" };
      }
      void options.refreshUsage?.();
      return true;
    },
    clearDetail() {
      requestedProjectId = undefined;
      detailGeneration++;
      detail.value = { kind: "idle" };
    },
    clear() {
      lastDownloadActivation.clear();
      accountGeneration++;
      requestedProjectId = undefined;
      listGeneration++;
      detailGeneration++;
      list.value = { kind: "idle" };
      detail.value = { kind: "idle" };
    },
    audioDownloadUrl: (audioAssetId) => gateway.audioDownloadUrl(audioAssetId),
    allowAudioDownload(audioAssetId, activatedAt) {
      const previous = lastDownloadActivation.get(audioAssetId);
      if (previous !== undefined && activatedAt - previous < downloadCooldownMs) return false;

      for (const [id, time] of lastDownloadActivation) {
        if (activatedAt - time >= downloadCooldownMs) lastDownloadActivation.delete(id);
      }
      lastDownloadActivation.set(audioAssetId, activatedAt);
      return true;
    },
    createAssetResolution: (initial) => createAssetResolution(gateway, initial),
    signInUrl: () => options.signInUrl?.(),
    createPlayback: (audioAssetId) => {
      const playbackOptions: Parameters<typeof createSectionPlayback>[0] = {
        audioAssetId,
        gateway,
        scheduler,
      };
      if (options.signInAgain) playbackOptions.signInAgain = options.signInAgain;
      if (options.logPlayback) playbackOptions.log = options.logPlayback;
      return createSectionPlayback(playbackOptions);
    },
  };
}

function projectMissing(error: unknown): boolean {
  return error instanceof ApiError && [400, 403, 404, 422].includes(error.status);
}

export const projectsKey: InjectionKey<Projects> = Symbol("projects");

export function useProjects(): Projects {
  const projects = inject(projectsKey);
  if (!projects) throw new Error("The Projects module was not provided.");
  return projects;
}
