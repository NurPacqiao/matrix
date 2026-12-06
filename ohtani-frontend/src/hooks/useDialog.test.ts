// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useDialog } from "./useDialog";

afterEach(() => {
  document.body.innerHTML = "";
});

function setUp() {
  const opener = document.body.appendChild(document.createElement("button"));
  const dialog = document.body.appendChild(document.createElement("div"));
  dialog.tabIndex = -1;
  opener.focus();
  const onClose = vi.fn();
  const hook = renderHook(({ open }) => {
    const ref = useDialog<HTMLDivElement>(open, onClose);
    ref.current = dialog;
    return ref;
  }, { initialProps: { open: false } });
  return { opener, dialog, onClose, hook };
}

describe("useDialog", () => {
  it("does nothing while closed", () => {
    const { opener, onClose } = setUp();

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));

    expect(onClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(opener);
  });

  it("takes focus when opened, closes on Escape and hands focus back", () => {
    const { opener, dialog, onClose, hook } = setUp();

    hook.rerender({ open: true });
    expect(document.activeElement).toBe(dialog);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(onClose).toHaveBeenCalledOnce();

    hook.rerender({ open: false });
    expect(document.activeElement).toBe(opener);
  });
});
