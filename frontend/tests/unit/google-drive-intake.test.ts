import { describe, expect, it, vi } from "vitest";
import { readSelectedDriveFiles } from "@/lib/forms/google-drive-intake";

const signal = () => new AbortController().signal;
const text = { id: "text_1", name: "details.txt", mimeType: "text/plain" };
const photo = { id: "photo-2", name: "../front.jpg", mimeType: "image/jpeg" };

describe("selected Google Drive files", () => {
  it("retrieves only selected files from the fixed Google origin without credentials or redirects", async () => {
    const request = vi.fn(
      async (url: string | URL | Request) =>
        new Response(String(url).includes("text_1") ? "Make: Genesis" : "photo"),
    ) as unknown as typeof fetch;
    const result = await readSelectedDriveFiles(
      [text, photo],
      "private-token",
      signal(),
      request,
    );
    expect(result.text).toBe("Make: Genesis");
    expect(result.photos).toHaveLength(1);
    expect(result.photos[0].name).toBe(".._front.jpg");
    const calls = vi.mocked(request).mock.calls;
    expect(calls[0][0]).toBe(
      "https://www.googleapis.com/drive/v3/files/text_1?alt=media&supportsAllDrives=true",
    );
    expect(calls[0][1]).toMatchObject({
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      headers: { Authorization: "Bearer private-token" },
    });
  });

  it("rejects duplicate, unsupported and unsafe identifiers before sending anything", async () => {
    const request = vi.fn() as unknown as typeof fetch;
    for (const selected of [
      [text, text],
      [{ ...text, id: "../other" }],
      [{ ...text, mimeType: "application/pdf" }],
      [text, { ...text, id: "other" }],
    ])
      await expect(
        readSelectedDriveFiles(selected, "token", signal(), request),
      ).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });

  it("enforces actual streamed length even when a server reports a smaller length", async () => {
    const request = vi.fn(
      async () =>
        new Response(new Uint8Array(16385), { headers: { "content-length": "1" } }),
    ) as unknown as typeof fetch;
    await expect(
      readSelectedDriveFiles([text], "token", signal(), request),
    ).rejects.toThrow("larger");
  });

  it("rejects oversized metadata and invalid UTF-8 without returning partial files", async () => {
    const oversized = vi.fn(
      async () => new Response("x", { headers: { "content-length": "16385" } }),
    ) as unknown as typeof fetch;
    await expect(
      readSelectedDriveFiles([text], "token", signal(), oversized),
    ).rejects.toThrow("larger");
    const invalid = vi.fn(
      async () => new Response(new Uint8Array([255])),
    ) as unknown as typeof fetch;
    await expect(
      readSelectedDriveFiles([text], "token", signal(), invalid),
    ).rejects.toThrow("UTF-8");
  });

  it("honours cancellation before accessing Drive", async () => {
    const controller = new AbortController();
    controller.abort();
    const request = vi.fn() as unknown as typeof fetch;
    await expect(
      readSelectedDriveFiles([text], "token", controller.signal, request),
    ).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
});
