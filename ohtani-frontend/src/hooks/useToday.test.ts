// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../lib/api";
import { loadHistory } from "../lib/history";
import { buildDailyPlan } from "../lib/plan";
import { loadTasks, saveTasks, type DayTasks } from "../lib/tasks";
import { loadConfig, saveConfig, type UserConfig } from "../lib/userConfig";
import type { DayLog } from "../types";
import { useToday } from "./useToday";

vi.mock("../lib/tasks", async (original) => ({
  ...(await original<typeof import("../lib/tasks")>()),
  loadTasks: vi.fn(),
  saveTasks: vi.fn(),
}));
vi.mock("../lib/history", async (original) => ({
  ...(await original<typeof import("../lib/history")>()),
  loadHistory: vi.fn(),
}));
vi.mock("../lib/userConfig", async (original) => ({
  ...(await original<typeof import("../lib/userConfig")>()),
  loadConfig: vi.fn(),
  saveConfig: vi.fn(),
}));

const NOW = new Date(2026, 10, 24, 10, 0); // Tuesday 24 Nov 2026, 10:00 local
const TODAY = "2026-11-24";
const CONFIG: UserConfig = { cells: [], tracks: {}, timetable: {} };

const currentPlan = () => buildDailyPlan([], {}, undefined, NOW);

function serverHas(tasks: DayTasks, history: DayLog[] = []) {
  vi.mocked(loadTasks).mockResolvedValue(tasks);
  vi.mocked(loadHistory).mockResolvedValue(history);
  vi.mocked(loadConfig).mockResolvedValue(CONFIG);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.mocked(saveTasks).mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

async function loadedHook() {
  const hook = renderHook(() => useToday());
  await waitFor(() => expect(hook.result.current.tasks).not.toBeNull());
  return hook;
}

describe("useToday", () => {
  it("builds and saves today's plan on the first open of the day", async () => {
    serverHas({ lockedTasks: [], customTasks: [] });

    const { result } = await loadedHook();

    const plan = result.current.tasks!.lockedTasks;
    expect(plan.map((t) => t.trackId)).toEqual(currentPlan().map((t) => t.trackId));
    await waitFor(() => expect(result.current.saveState).toBe("saved"));
    expect(saveTasks).toHaveBeenCalledWith(TODAY, { lockedTasks: plan, customTasks: [] });
  });

  it("keeps a plan that is already current and doesn't save it again", async () => {
    const plan = currentPlan();
    serverHas({ lockedTasks: plan, customTasks: [{ text: "extra", isCompleted: false }] });

    const { result } = await loadedHook();

    expect(result.current.tasks!.lockedTasks).toEqual(plan);
    expect(result.current.config).toBe(CONFIG);
    expect(result.current.saveState).toBe("idle");
    expect(saveTasks).not.toHaveBeenCalled();
  });

  it("includes today, as shown on screen, in the history", async () => {
    const yesterday: DayLog = { date: "2026-11-23", lockedTasks: [], customTasks: [] };
    serverHas({ lockedTasks: currentPlan(), customTasks: [] }, [yesterday]);
    const { result } = await loadedHook();

    act(() => result.current.update({ customTasks: [{ text: "new", isCompleted: false }] }));

    const today = result.current.history!.find((d) => d.date === TODAY);
    expect(result.current.history).toContainEqual(yesterday);
    expect(today?.customTasks).toEqual([{ text: "new", isCompleted: false }]);
  });

  it("saves edits one after another, in order", async () => {
    serverHas({ lockedTasks: currentPlan(), customTasks: [] });
    const { result } = await loadedHook();
    let finishFirst!: () => void;
    vi.mocked(saveTasks).mockImplementationOnce(() => new Promise<void>((resolve) => (finishFirst = resolve)));

    act(() => result.current.update({ customTasks: [{ text: "a", isCompleted: false }] }));
    act(() => result.current.update({ customTasks: [{ text: "b", isCompleted: false }] }));

    await waitFor(() => expect(saveTasks).toHaveBeenCalledTimes(1));
    await act(async () => {}); // the second save still waits for the first
    expect(saveTasks).toHaveBeenCalledTimes(1);
    expect(result.current.saveState).toBe("saving");
    await act(async () => finishFirst());
    await waitFor(() => expect(result.current.saveState).toBe("saved"));
    expect(vi.mocked(saveTasks).mock.calls.map(([, tasks]) => tasks.customTasks[0].text)).toEqual(["a", "b"]);
  });

  it("reports a failed save and can retry it", async () => {
    serverHas({ lockedTasks: currentPlan(), customTasks: [] });
    const { result } = await loadedHook();
    vi.mocked(saveTasks).mockRejectedValueOnce(new ApiError(503, "/tasks"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    act(() => result.current.update({ customTasks: [{ text: "a", isCompleted: false }] }));
    await waitFor(() => expect(result.current.saveState).toBe("error"));

    act(() => {
      result.current.retrySave();
    });
    await waitFor(() => expect(result.current.saveState).toBe("saved"));
    expect(saveTasks).toHaveBeenCalledTimes(2);
  });

  it("saves a grid edit before showing it", async () => {
    serverHas({ lockedTasks: currentPlan(), customTasks: [] });
    const { result } = await loadedHook();
    vi.mocked(saveConfig).mockResolvedValueOnce(undefined);
    const edited = { ...CONFIG, cells: ["new text"] };

    await act(() => result.current.updateConfig(edited));

    expect(saveConfig).toHaveBeenCalledWith(edited);
    expect(result.current.config).toBe(edited);
  });

  it("keeps the old grid when saving an edit fails", async () => {
    serverHas({ lockedTasks: currentPlan(), customTasks: [] });
    const { result } = await loadedHook();
    vi.mocked(saveConfig).mockRejectedValueOnce(new ApiError(500, "/matrix"));

    await act(() => expect(result.current.updateConfig({ ...CONFIG, cells: ["lost"] })).rejects.toThrow());

    expect(result.current.config).toBe(CONFIG);
  });

  it("works out the streak from the history, today included", async () => {
    const done = currentPlan().map((t) => ({ ...t, isCompleted: true }));
    serverHas({ lockedTasks: done, customTasks: [] }, [{ date: "2026-11-23", lockedTasks: done, customTasks: [] }]);

    const { result } = await loadedHook();

    expect(result.current.streak).toMatchObject({ streak: 2, todayDone: true });
  });

  it("shows a load error when the API can't be reached", async () => {
    vi.mocked(loadTasks).mockRejectedValue(new TypeError("Failed to fetch"));
    vi.mocked(loadHistory).mockResolvedValue([]);
    vi.mocked(loadConfig).mockResolvedValue(CONFIG);
    vi.spyOn(console, "error").mockImplementation(() => {});

    const { result } = renderHook(() => useToday());

    await waitFor(() => expect(result.current.loadError).toBe(true));
    expect(result.current.tasks).toBeNull();
  });
});
