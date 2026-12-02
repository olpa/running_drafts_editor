import { describe, expect, it, vi } from "vitest";
import { createApiRequester } from "../shared/http.ts";
import { createProjectsGateway } from "./gateway.ts";

describe("Project deletion gateway", () => {
  it("sends a credentialed DELETE and requires HTTP 204", async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    const api = createApiRequester({ baseUrl: "https://api.example.test/api/v1", request });
    const gateway = createProjectsGateway(api, request);

    await expect(gateway.deleteProject("project/id")).resolves.toBeUndefined();
    expect(request).toHaveBeenCalledWith(
      "https://api.example.test/api/v1/projects/project%2Fid",
      expect.objectContaining({ method: "DELETE", credentials: "include" }),
    );
    await expect(gateway.deleteProject("project/id")).rejects.toMatchObject({ status: 200 });
  });
});
