import { nextTick, ref, type Ref } from "vue";
import { ApiError } from "../shared/http.ts";

export function useTitleRename(options: {
  title(): string;
  resource: "Project" | "Section";
  authorize(): boolean;
  save(title: string, signal: AbortSignal): Promise<boolean>;
  field: Ref<HTMLTextAreaElement | null>;
  focusTarget(): HTMLElement | null;
}) {
  const renameOpen = ref(false);
  const draftTitle = ref("");
  const savingTitle = ref(false);
  const titleError = ref("");
  const invalidTitle = ref(false);
  const renameBlocked = ref<"signIn" | "unavailable" | null>(null);
  const renameAnnouncement = ref("");
  let renameRequest: InstanceType<typeof globalThis.AbortController> | undefined;
  let hintTimeout: ReturnType<typeof globalThis.setTimeout> | undefined;

  function clearTitleError(): void {
    globalThis.clearTimeout(hintTimeout);
    titleError.value = "";
    invalidTitle.value = false;
  }

  function resetRename(): void {
    renameRequest?.abort();
    renameRequest = undefined;
    renameOpen.value = false;
    draftTitle.value = "";
    savingTitle.value = false;
    clearTitleError();
    renameAnnouncement.value = "";
  }

  async function openRename(): Promise<void> {
    if (!options.authorize()) return;
    draftTitle.value = options.title();
    renameAnnouncement.value = "";
    renameOpen.value = true;
    await nextTick();
    options.field.value?.focus();
    options.field.value?.select();
  }

  async function closeRename(): Promise<void> {
    resetRename();
    await nextTick();
    options.focusTarget()?.focus({ preventScroll: true });
  }

  function cancelRename(): void {
    void closeRename();
  }

  async function saveTitle(): Promise<void> {
    if (!renameOpen.value || savingTitle.value || renameBlocked.value || !options.authorize())
      return;
    clearTitleError();
    const request = new globalThis.AbortController();
    renameRequest = request;
    savingTitle.value = true;
    renameAnnouncement.value = "Saving…";
    try {
      const saved = await options.save(
        draftTitle.value,
        globalThis.AbortSignal.any([request.signal, globalThis.AbortSignal.timeout(60_000)]),
      );
      if (renameRequest !== request) return;
      if (!saved) throw new Error("Rename could not be confirmed");
      const closing = closeRename();
      renameAnnouncement.value = `${options.resource} renamed.`;
      await closing;
    } catch (error) {
      if (renameRequest !== request) return;
      renameAnnouncement.value = "";
      if (error instanceof ApiError && error.status === 401) {
        renameBlocked.value = "signIn";
      } else if (error instanceof ApiError && error.status === 404) {
        renameBlocked.value = "unavailable";
      } else if (error instanceof ApiError && [400, 422].includes(error.status)) {
        invalidTitle.value = true;
        titleError.value = "Enter a title with 1 to 200 characters and no control characters.";
        if (error.problem?.detail) titleError.value += ` ${error.problem.detail}`;
      } else {
        titleError.value = "Couldn’t confirm the new title. Try again.";
        hintTimeout = globalThis.setTimeout(clearTitleError, 6_000);
      }
      await nextTick();
      if (renameRequest === request) options.field.value?.focus();
    } finally {
      if (renameRequest === request) {
        renameRequest = undefined;
        savingTitle.value = false;
      }
    }
  }

  return {
    renameOpen,
    draftTitle,
    savingTitle,
    titleError,
    invalidTitle,
    renameBlocked,
    renameAnnouncement,
    clearTitleError,
    resetRename,
    openRename,
    cancelRename,
    saveTitle,
  };
}
