// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CELL_TEXTS } from "../data/matrix";
import { EMPTY_CONFIG, type UserConfig } from "../lib/userConfig";
import Matrix from "./Matrix";

afterEach(cleanup);

const config: UserConfig = { cells: DEFAULT_CELL_TEXTS.map((t, i) => (i === 40 ? "Ship the app" : t)), tracks: {}, timetable: {} };

describe("Matrix", () => {
  it("shows a placeholder while the config loads", () => {
    const { container } = render(<Matrix config={null} history={null} loadError={false} onSaveConfig={vi.fn()} />);

    expect(container.querySelector(".animate-pulse")).not.toBeNull();
  });

  it("edits a cell through onSaveConfig and closes with Escape", async () => {
    const onSaveConfig = vi.fn().mockResolvedValue(undefined);
    render(<Matrix config={config} history={[]} loadError={false} onSaveConfig={onSaveConfig} />);

    fireEvent.click(screen.getByText("Ship the app"));
    const dialog = screen.getByRole("dialog");
    expect(document.activeElement).toBe(dialog);
    fireEvent.change(screen.getByPlaceholderText("Write this cell…"), { target: { value: "Ship v1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onSaveConfig).toHaveBeenCalledOnce());
    expect(onSaveConfig.mock.calls[0][0].cells[40]).toBe("Ship v1");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("counts completions of the last 90 days only", () => {
    const done = (date: string) => ({ date, customTasks: [], lockedTasks: [{ text: "x", isCompleted: true, matrixId: 1 }] });
    const today = new Date();
    const key = (daysAgo: number) =>
      new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo, 12).toLocaleDateString("sv-SE");
    render(
      <Matrix config={config} history={[done(key(0)), done(key(89)), done(key(90))]} loadError={false} onSaveConfig={vi.fn()} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Full 9×9" }));
    fireEvent.click(screen.getAllByTitle("R1 C1")[0]);

    expect(screen.getByText(/Done as a daily task/).textContent).toContain("2 times in the last 90 days");
  });

  it("shows the placeholder grid with a warning when loading failed", () => {
    render(<Matrix config={null} history={null} loadError onSaveConfig={vi.fn()} />);

    expect(screen.getByText(/Couldn't reach the API/)).toBeTruthy();
    expect(screen.getAllByRole("button").length).toBeGreaterThan(9);
    expect(EMPTY_CONFIG.cells).toHaveLength(81);
  });
});
