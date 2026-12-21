import { ApiError, jsonHeaders, readProblemDetails, type ApiRequester } from "../shared/http.ts";
import type { AudioAssetSummary, ProjectSummary } from "../shared/project-types.ts";

export interface SectionSummary {
  id: string;
  position: number;
  title?: string | null;
  audioAsset: AudioAssetSummary;
}

export interface ProjectListItem extends ProjectSummary {
  observedDurationMs: number;
}

export interface ProjectDetail extends ProjectSummary {
  serverTime: string;
  document: { sections: SectionSummary[] };
}

export interface AudioAssetRead {
  audioAsset: AudioAssetSummary;
  serverTime: string;
}

export interface PlaybackProbeResult {
  status: number;
  referenceId: string | null;
}

/** Backend operations for the Project browser. */
export interface ProjectsGateway {
  listProjects(): Promise<ProjectListItem[]>;
  deleteProject(projectId: string): Promise<void>;
  renameProject(projectId: string, title: string, signal: AbortSignal): Promise<ProjectSummary>;
  renameSection(
    projectId: string,
    sectionId: string,
    title: string,
    signal: AbortSignal,
  ): Promise<SectionSummary>;
  getProjectDetail(projectId: string): Promise<ProjectDetail>;
  getAudioAsset(audioAssetId: string): Promise<AudioAssetRead>;
  confirmEnded(audioAssetId: string, frameCount: number): Promise<AudioAssetSummary>;
  audioDownloadUrl(audioAssetId: string): string;
  resolvePlaybackUrl(audioAssetId: string, signal: AbortSignal): Promise<string>;
  probePlayback(url: string, signal: AbortSignal): Promise<PlaybackProbeResult>;
}

export function createProjectsGateway(
  api: ApiRequester,
  request: typeof fetch = fetch.bind(window),
  // Detail actions report session expiry inline on the selected card.
  detailApi: ApiRequester = api,
): ProjectsGateway {
  async function playbackRequest(
    method: "HEAD" | "GET",
    url: string,
    signal: AbortSignal,
    headers?: HeadersInit,
  ): Promise<Response> {
    const init: RequestInit = {
      method,
      credentials: "include",
      redirect: "follow",
      signal,
    };
    if (headers) init.headers = headers;
    const response = await request(url, init);
    if (response.ok) return response;
    throw new ApiError(method, url, response.status, await readProblemDetails(response));
  }

  return {
    async listProjects() {
      const result = await api.json<{ projects: ProjectListItem[] }>("GET", "/projects");
      return result.projects;
    },
    deleteProject: (id) => detailApi.noContent("DELETE", `/projects/${encodeURIComponent(id)}`),
    renameProject: (id, title, signal) =>
      detailApi.json("PATCH", `/projects/${encodeURIComponent(id)}`, {
        headers: jsonHeaders(),
        body: JSON.stringify({ title }),
        signal,
      }),
    renameSection: (projectId, sectionId, title, signal) =>
      detailApi.json(
        "PATCH",
        `/projects/${encodeURIComponent(projectId)}/sections/${encodeURIComponent(sectionId)}`,
        {
          headers: jsonHeaders(),
          body: JSON.stringify({ title }),
          signal,
        },
      ),
    getProjectDetail: (projectId) => api.json("GET", `/projects/${encodeURIComponent(projectId)}`),
    getAudioAsset: (id) => detailApi.json("GET", `/audio-assets/${encodeURIComponent(id)}`),
    confirmEnded: (id, frameCount) =>
      detailApi.json("POST", `/audio-assets/${encodeURIComponent(id)}/confirm-ended`, {
        headers: jsonHeaders(),
        body: JSON.stringify({ frameCount }),
      }),
    audioDownloadUrl: (audioAssetId) =>
      api.url(`/audio-assets/${encodeURIComponent(audioAssetId)}/download`),
    async resolvePlaybackUrl(audioAssetId, signal) {
      const latest = api.url(`/audio-assets/${encodeURIComponent(audioAssetId)}/playback/latest`);
      const response = await playbackRequest("HEAD", latest, signal);
      return response.url || latest;
    },
    async probePlayback(url, signal) {
      const response = await playbackRequest("GET", url, signal, { Range: "bytes=0-0" });
      return {
        status: response.status,
        referenceId: null,
      };
    },
  };
}
