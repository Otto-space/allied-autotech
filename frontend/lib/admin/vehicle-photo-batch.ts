export type PhotoBatchItem = {
  assetToken: string;
  altText: string | null;
  sortOrder: number;
  isPrimary: boolean;
};

export type PhotoBatchRequest = PhotoBatchItem & { expectedVersion: number };

export class PhotoBatchPartialError extends Error {
  constructor(
    readonly confirmedCount: number,
    cause: unknown,
  ) {
    super(
      "Some photos were attached before the batch stopped. Retry the same batch or refresh and reconcile the gallery.",
      { cause },
    );
    this.name = "PhotoBatchPartialError";
  }
}

/**
 * Submit one ticket at a time. A retry repeats the exact request whose receipt
 * was not confirmed; the server's ticket replay handles a lost response.
 * Tokens and the current cursor stay in memory and are never persisted here.
 */
export function createPhotoBatchExecutor(
  initialVersion: number,
  input: readonly PhotoBatchItem[],
  submit: (request: PhotoBatchRequest, signal?: AbortSignal) => Promise<unknown>,
) {
  if (
    !Number.isSafeInteger(initialVersion) ||
    initialVersion < 0 ||
    initialVersion > Number.MAX_SAFE_INTEGER - input.length ||
    input.length < 1 ||
    input.length > 20 ||
    input.some(
      (item) =>
        !item.assetToken ||
        !Number.isSafeInteger(item.sortOrder) ||
        item.sortOrder < 0 ||
        item.sortOrder > 10000 ||
        (item.altText !== null &&
          (typeof item.altText !== "string" || item.altText.length > 240)) ||
        typeof item.isPrimary !== "boolean",
    ) ||
    new Set(input.map((item) => item.assetToken)).size !== input.length ||
    input.filter((item) => item.isPrimary).length > 1
  )
    throw new Error("The photo batch is invalid.");

  // Capture exact requests once so retries cannot change a ticket's metadata.
  const requests = input.map((item, index) => ({
    assetToken: item.assetToken,
    altText: item.altText,
    sortOrder: item.sortOrder,
    isPrimary: item.isPrimary,
    expectedVersion: initialVersion + index,
  }));
  let confirmed = 0;
  let lastResult: unknown;
  let running = false;

  return {
    get confirmedCount() {
      return confirmed;
    },
    async execute(signal?: AbortSignal) {
      if (running) throw new Error("The photo batch is already running.");
      running = true;
      try {
        while (confirmed < requests.length) {
          const request = requests[confirmed];
          let result: unknown;
          try {
            signal?.throwIfAborted();
            result = await submit({ ...request }, signal);
            signal?.throwIfAborted();
            const payload =
              result && typeof result === "object" && "data" in result
                ? result.data
                : null;
            const version =
              payload && typeof payload === "object" && "version" in payload
                ? payload.version
                : null;
            if (version !== request.expectedVersion + 1)
              throw new Error("The photo receipt could not be verified.");
          } catch (failure) {
            if (confirmed > 0) throw new PhotoBatchPartialError(confirmed, failure);
            throw failure;
          }
          confirmed++;
          lastResult = result;
        }
        return lastResult;
      } finally {
        running = false;
      }
    },
  };
}
