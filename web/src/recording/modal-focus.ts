import type { ObjectDirective } from "vue";

const focusableSelector =
  "button, input, select, textarea, a[href], summary, [tabindex], [contenteditable]:not([contenteditable=false])";

function canFocus(element: HTMLElement): boolean {
  return (
    element.isConnected &&
    !element.matches(":disabled, input[type=hidden]") &&
    !element.closest("[hidden], [inert]") &&
    globalThis.getComputedStyle(element).visibility === "visible" &&
    (element.checkVisibility?.() ?? true)
  );
}

function tabbableControls(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(focusableSelector)]
    .filter((element) => element.tabIndex >= 0 && canFocus(element))
    .sort((a, b) => (a.tabIndex || Infinity) - (b.tabIndex || Infinity));
}

/** Browser adapter for a modal's focus, Escape, and background interaction. */
export const modalFocus: ObjectDirective<HTMLElement, string | undefined> = {
  mounted(element, { value: initialFocus }) {
    const previous = document.activeElement;
    const dialog = element.querySelector<HTMLElement>('[role="dialog"]');
    const focusDialog = () => dialog?.focus({ preventScroll: true });
    const blocked = new Map<HTMLElement, boolean>();
    const backgroundObserver = new MutationObserver(blockBackground);

    function blockBackground(): void {
      let current: HTMLElement | null = element;
      while (current?.parentElement) {
        for (const sibling of current.parentElement.children) {
          if (sibling instanceof HTMLElement && sibling !== current && !blocked.has(sibling)) {
            blocked.set(sibling, sibling.inert);
            sibling.inert = true;
          }
        }
        current = current.parentElement;
        if (current === document.body) break;
      }
    }
    blockBackground();
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      backgroundObserver.observe(parent, { childList: true });
      if (parent === document.body) break;
    }

    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        return;
      }
      if (event.key !== "Tab") return;
      const controls = tabbableControls(element);
      const index = controls.indexOf(document.activeElement as HTMLElement);
      const next = event.shiftKey
        ? index <= 0
          ? controls.at(-1)
          : controls[index - 1]
        : controls[(index + 1) % controls.length];
      event.preventDefault();
      if (next) next.focus();
      else focusDialog();
    };
    const restoreModalFocus = (changes: MutationRecord[]) => {
      const focused = document.activeElement;
      if (!(focused instanceof HTMLElement) || !element.contains(focused)) {
        focusDialog();
        return;
      }
      if (
        changes.some((change) => change.type === "attributes" && change.target.contains(focused)) &&
        !canFocus(focused)
      )
        focusDialog();
    };
    const preserveBackdropFocus = (event: PointerEvent) => {
      if (event.target === element) event.preventDefault();
    };
    element.addEventListener("keydown", keydown);
    element.addEventListener("pointerdown", preserveBackdropFocus);
    const initialControl = initialFocus && element.querySelector<HTMLElement>(initialFocus);
    if (initialControl) initialControl.focus({ preventScroll: true });
    else focusDialog();
    const contentObserver = new MutationObserver(restoreModalFocus);
    contentObserver.observe(element, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["class", "disabled", "hidden", "inert", "style", "tabindex"],
    });

    cleanups.set(element, () => {
      contentObserver.disconnect();
      backgroundObserver.disconnect();
      element.removeEventListener("keydown", keydown);
      element.removeEventListener("pointerdown", preserveBackdropFocus);
      for (const [sibling, wasInert] of blocked) sibling.inert = wasInert;
      if (previous instanceof HTMLElement && canFocus(previous)) {
        previous.focus({ preventScroll: true });
        return;
      }
      const heading = [...document.querySelectorAll<HTMLElement>('main h1[tabindex="-1"]')].find(
        canFocus,
      );
      heading?.focus({ preventScroll: true });
    });
  },
  unmounted(element) {
    cleanups.get(element)?.();
    cleanups.delete(element);
  },
};
const cleanups = new WeakMap<HTMLElement, () => void>();
