// Jest runs in Node, which has Blob but no FileReader. This adapter only models
// reading test bytes; it is never imported by production code or live probes.
export function fixtureFileReader() {
  const original = Object.getOwnPropertyDescriptor(globalThis, "FileReader");
  beforeAll(() => {
    class FixtureReader {
      result: string | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      private cancelled = false;
      readAsDataURL(blob: Blob) {
        void blob.arrayBuffer().then(
          (buffer) => {
            if (this.cancelled) return;
            this.result = `data:${blob.type};base64,${Buffer.from(buffer).toString("base64")}`;
            this.onload?.();
          },
          () => this.onerror?.(),
        );
      }
      abort() {
        this.cancelled = true;
        this.onabort?.();
      }
    }
    Object.defineProperty(globalThis, "FileReader", {
      configurable: true,
      value: FixtureReader,
    });
  });
  afterAll(() => {
    if (original) Object.defineProperty(globalThis, "FileReader", original);
    else Reflect.deleteProperty(globalThis, "FileReader");
  });
}
