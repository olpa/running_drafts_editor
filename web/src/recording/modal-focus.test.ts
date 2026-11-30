import { flushPromises, mount } from "@vue/test-utils";
import { defineComponent } from "vue";
import { expect, it } from "vitest";
import { modalFocus } from "./modal-focus.ts";

const Dialog = defineComponent({
  directives: { modalFocus },
  template: `
    <div v-modal-focus>
      <section role="dialog" tabindex="-1">
        <button type="button" disabled>Disabled</button>
        <button type="button" tabindex="-1">Programmatic only</button>
        <input type="hidden" />
        <button type="button" hidden>Hidden</button>
        <input type="range" aria-label="Cue sound volume" />
        <a href="#help">Help</a>
      </section>
    </div>
  `,
});

function tab(shiftKey = false): void {
  document.activeElement?.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true }),
  );
}

it("contains tabbing and keeps newly inserted background content inert", async () => {
  const shell = document.createElement("div");
  const mountPoint = document.createElement("div");
  const trigger = document.createElement("button");
  shell.append(trigger, mountPoint);
  document.body.append(shell);
  trigger.focus();
  const view = mount(Dialog, { attachTo: mountPoint });
  try {
    expect(document.activeElement).toBe(view.get('[role="dialog"]').element);
    tab();
    expect(document.activeElement).toBe(view.get('input[type="range"]').element);
    tab();
    expect(document.activeElement).toBe(view.get("a").element);
    tab();
    expect(document.activeElement).toBe(view.get('input[type="range"]').element);
    tab(true);
    expect(document.activeElement).toBe(view.get("a").element);

    const replacement = document.createElement("main");
    replacement.innerHTML = '<h1 tabindex="-1">Project</h1><button type="button">Record</button>';
    trigger.replaceWith(replacement);
    await flushPromises();
    expect(replacement.inert).toBe(true);

    const slider = view.get<HTMLInputElement>('input[type="range"]').element;
    slider.focus();
    slider.disabled = true;
    await flushPromises();
    expect(document.activeElement).toBe(view.get('[role="dialog"]').element);
    tab();
    expect(document.activeElement).toBe(view.get("a").element);

    view.unmount();
    expect(replacement.inert).toBeFalsy();
    expect(document.activeElement).toBe(replacement.querySelector("h1"));
  } finally {
    if (view.exists()) view.unmount();
    shell.remove();
  }
});
