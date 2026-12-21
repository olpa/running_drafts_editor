import type { Meta, StoryObj } from "@storybook/vue3-vite";
import { defineComponent, h, provide, shallowReactive, type PropType } from "vue";
import {
  createMemoryHistory,
  createRouter,
  routeLocationKey,
  routerKey,
  RouterView,
  routerViewLocationKey,
} from "vue-router";
import { createSession, sessionKey } from "../session/session.ts";
import { createStorySessionGateway, createStorySessionLocation } from "../session/story-gateway.ts";
import { ApiError } from "../shared/http.ts";
import type { ProjectDetail } from "./gateway.ts";
import ProjectDetailPage from "./ProjectDetailPage.vue";
import ProjectListPage from "./ProjectListPage.vue";
import { createProjects, projectsKey } from "./projects.ts";

type Scenario = "success" | "retry" | "signIn" | "unavailable";
const projectId = "sample-project";
const path = `/projects/${projectId}`;
const timestamp = "2026-12-05T12:05:00Z";

const Review = defineComponent({
  props: {
    scenario: { type: String as PropType<Scenario>, required: true },
  },
  setup(props) {
    const activity = () => undefined;
    const session = createSession(
      createStorySessionGateway(
        {
          initialState: "signedIn",
          displayName: "Sample Account",
          verifiedEmail: "",
          accountId: "sample-account",
          providerKey: "google",
          sessionExpiresAt: Date.parse("2099-01-01T00:00:00Z"),
        },
        activity,
      ),
      createStorySessionLocation(activity),
    );
    let project: ProjectDetail = {
      id: projectId,
      title: "Ideas for the next draft",
      createdAt: timestamp,
      updatedAt: timestamp,
      serverTime: timestamp,
      document: { sections: [] },
    };
    let attempts = 0;
    const unexpected = () => {
      throw new Error("Unexpected request in the Project rename story.");
    };
    const projects = createProjects(
      {
        listProjects: async () => [{ ...project, observedDurationMs: 0 }],
        async getProjectDetail(id) {
          if (id !== projectId) return unexpected();
          return project;
        },
        async renameSection() {
          throw new Error("Unexpected section rename");
        },
        async renameProject(id, title, signal) {
          if (id !== projectId) return unexpected();
          await new Promise((resolve) => setTimeout(resolve, 900));
          signal.throwIfAborted();
          if (props.scenario === "signIn") throw new ApiError("PATCH", path, 401);
          if (props.scenario === "unavailable") throw new ApiError("PATCH", path, 404);
          if (props.scenario === "retry" && attempts++ === 0) {
            throw new ApiError("PATCH", path, 503);
          }
          const canonical = title.normalize("NFC").trim();
          if (!canonical || /\p{Cc}/u.test(canonical) || [...canonical].length > 200) {
            throw new ApiError("PATCH", path, 422);
          }
          project = { ...project, title: canonical };
          return {
            id: project.id,
            title: project.title,
            createdAt: timestamp,
            updatedAt: timestamp,
          };
        },
        deleteProject: unexpected,
        getAudioAsset: unexpected,
        confirmEnded: unexpected,
        audioDownloadUrl: unexpected,
        resolvePlaybackUrl: unexpected,
        probePlayback: unexpected,
      },
      undefined,
      {
        authorizeWrite: () => session.authorizeWrite(),
        signInUrl: () => "#preview-sign-in",
      },
    );
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: "/projects", name: "projects", component: ProjectListPage },
        {
          path: "/projects/:projectId",
          name: "project-detail",
          component: ProjectDetailPage,
          props: true,
        },
      ],
    });
    const route = shallowReactive({ ...router.currentRoute.value });
    router.afterEach((to, _from, failure) => {
      if (failure) return;
      Object.assign(route, to);
      if (to.name === "projects") void projects.loadList();
      else void projects.loadProject(projectId);
    });
    provide(routerKey, router);
    provide(routeLocationKey, route);
    provide(routerViewLocationKey, router.currentRoute);
    provide(sessionKey, session);
    provide(projectsKey, projects);
    void session.bootstrap();
    void router.replace(path);
    return () => h(RouterView);
  },
});

const meta = {
  title: "Projects/Project rename",
  component: Review,
  render: (args) => ({
    setup: () => () => h(Review, { ...args, key: args.scenario }),
  }),
  argTypes: { scenario: { control: false, table: { disable: true } } },
} satisfies Meta<typeof Review>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RenameProject: Story = { args: { scenario: "success" } };
export const RetryAfterFailure: Story = { args: { scenario: "retry" } };
export const SignInRequired: Story = { args: { scenario: "signIn" } };
export const ProjectUnavailable: Story = { args: { scenario: "unavailable" } };
