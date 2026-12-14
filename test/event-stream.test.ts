import { expect, it, vi } from "vitest";
import { SSEStreamingApi } from "hono/streaming";
import { buildApp } from "@corpos/api";
import { clearFirmEvents, createCompany, publishFirmEvent } from "@corpos/core";

it("stops the disconnected event stream without interrupting another console", async () => {
  const company = await createCompany({ dbPath: ":memory:" });
  const app = buildApp(company);
  clearFirmEvents();
  const abort = new AbortController();
  const writes = vi.spyOn(SSEStreamingApi.prototype, "writeSSE");
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  async function connect(signal?: AbortSignal) {
    const response = await app.request("/api/events", { signal });
    const reader = response.body?.getReader();
    if (!reader) throw Error("SSE response missing");
    async function next() {
      const part = await reader.read();
      if (part.done) throw Error("SSE closed early");
      return JSON.parse(new TextDecoder().decode(part.value).replace(/^data: /, "")).type;
    }
    expect(await next()).toBe("snapshot");
    expect(await next()).toBe("heartbeat");
    await vi.advanceTimersByTimeAsync(0);
    return { reader, next };
  }
  try {
    const a = await connect();
    const b = await connect(abort.signal);
    expect(vi.getTimerCount()).toBe(2);
    await a.reader.cancel();
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(1);

    writes.mockClear();
    publishFirmEvent("test.active");
    expect(await b.next()).toBe("test.active");
    expect(writes).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await b.next()).toBe("heartbeat");
    expect(writes).toHaveBeenCalledTimes(2);

    abort.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(0);
    expect((await b.reader.read()).done).toBe(true);
    writes.mockClear();
    publishFirmEvent("test.closed");
    await vi.advanceTimersByTimeAsync(45_000);
    expect(writes).not.toHaveBeenCalled();
  } finally {
    abort.abort();
    writes.mockRestore();
    vi.useRealTimers();
    clearFirmEvents();
    company.close();
  }
});
