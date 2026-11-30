import type { ObjectDirective } from "vue";

/** Browser adapter for a modal's focus, Escape, and background interaction. */
export const modalFocus: ObjectDirective<HTMLElement, () => void> = {
  mounted(element, binding) {
    const previous = document.activeElement;
    const blocked: { element: HTMLElement; inert: boolean }[] = [];
    let current: HTMLElement | null = element;
    while (current?.parentElement) {
      for (const sibling of current.parentElement.children) {
        if (sibling instanceof HTMLElement && sibling !== current) {
          blocked.push({ element: sibling, inert: sibling.inert });
          sibling.inert = true;
        }
      }
      current = current.parentElement;
      if (current === document.body) break;
    }
    const targets = () =>
      [
        ...element.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]',
        ),
      ].filter((target) => !target.closest("[hidden], [inert]"));
    const dialog = element.querySelector<HTMLElement>('[role="dialog"]');
    const focusDialog = () => dialog?.focus({ preventScroll: true });
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        binding.value();
      }
      if (event.key !== "Tab") return;
      const available = targets();
      const index = available.indexOf(document.activeElement as HTMLElement);
      const next = event.shiftKey
        ? index <= 0
          ? available.length - 1
          : index - 1
        : (index + 1) % available.length;
      event.preventDefault();
      available[next]?.focus();
    };
    element.addEventListener("keydown", keydown);
    focusDialog();
    const observer = new MutationObserver(() => {
      if (
        !element.contains(document.activeElement) ||
        (document.activeElement instanceof HTMLElement &&
          document.activeElement.closest("[inert], [hidden]"))
      ) {
        focusDialog();
      }
    });
    observer.observe(element, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["disabled", "hidden", "inert"],
    });

    cleanups.set(element, () => {
      observer.disconnect();
      element.removeEventListener("keydown", keydown);
      for (const item of blocked) item.element.inert = item.inert;
      if (previous instanceof HTMLElement && previous.isConnected) {
        previous.focus();
        return;
      }
      document.querySelector<HTMLElement>('h1[tabindex="-1"], h2[tabindex="-1"]')?.focus();
    });
  },
  unmounted(element) {
    cleanups.get(element)?.();
    cleanups.delete(element);
  },
};
const cleanups = new WeakMap<HTMLElement, () => void>();
