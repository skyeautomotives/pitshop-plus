import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("./supabase", () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));

describe("OpenAI speech switch", () => {
  beforeEach(() => {
    vi.resetModules();
    invoke.mockReset();
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: () => Promise.resolve() } });
    vi.stubGlobal("MediaRecorder", class {});
  });

  it("uses OpenAI speech when the server has it turned on", async () => {
    invoke.mockResolvedValue({ data: { enabled: true }, error: null });
    const s = await import("./speech");
    const heard = vi.fn();
    s.onCloudSpeech(heard);
    expect(await s.checkCloudSpeech()).toBe(true);
    expect(s.canListen()).toBe(true);
    expect(heard).toHaveBeenCalled();
    await s.checkCloudSpeech();
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("stays off when the server says no or can't be reached, and asks again later", async () => {
    invoke.mockResolvedValueOnce({ data: { enabled: false }, error: null }).mockRejectedValueOnce(new Error("offline"));
    const s = await import("./speech");
    expect(await s.checkCloudSpeech()).toBe(false);
    expect(await s.checkCloudSpeech()).toBe(false);
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it("stays off where the device can't record", async () => {
    vi.stubGlobal("MediaRecorder", undefined);
    const s = await import("./speech");
    expect(await s.checkCloudSpeech()).toBe(false);
    expect(invoke).not.toHaveBeenCalled();
  });
});
