import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  clients: [] as Array<{
    connect: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
    end: ReturnType<typeof vi.fn>;
  }>,
}));
vi.mock("pg", () => ({
  Client: class {
    connect = vi.fn().mockResolvedValue(undefined);
    query = vi.fn();
    end = vi.fn().mockResolvedValue(undefined);
    constructor() {
      mocks.clients.push(this);
    }
  },
}));
import { connectTestSchemaSetup } from "../helpers/test-schema-connection.js";

beforeEach(() => {
  mocks.clients.length = 0;
  for (const [key, value] of Object.entries({
    NODE_ENV: "test",
    DEPLOYMENT_ENV: "local",
    RUN_DATABASE_TESTS: "true",
    DB_HOST: "127.0.0.1",
    DB_PORT: "5432",
    TEST_DB_PORT: "5432",
    DB_NAME: "isolated_test",
    TEST_DB_NAME: "isolated_test",
    DB_USER: "runtime",
    DB_PASSWORD: "synthetic-runtime",
    TEST_DB_ADMIN_USER: "setup",
    TEST_DB_ADMIN_PASSWORD: "synthetic-setup",
  }))
    vi.stubEnv(key, value);
});
afterEach(() => vi.unstubAllEnvs());

describe("schema setup safety boundary", () => {
  it.each([
    ["DB_HOST", "staging.example.test"],
    ["DB_NAME", "application"],
    ["TEST_DB_PORT", "5433"],
    ["TEST_DB_ADMIN_USER", "runtime"],
    ["TEST_DB_ADMIN_PASSWORD", ""],
    ["DEPLOYMENT_ENV", "production"],
  ])("rejects unsafe %s before constructing a connection", async (key, value) => {
    vi.stubEnv(key, value);
    await expect(connectTestSchemaSetup()).rejects.toThrow(
      "explicit separate credentials",
    );
    expect(mocks.clients).toHaveLength(0);
  });

  it("closes setup connection if the catalog probe fails", async () => {
    const pending = connectTestSchemaSetup();
    // connect has already been invoked; rejecting its query simulates an
    // authenticated connection whose identity/privilege probe fails.
    mocks.clients[0]!.query.mockRejectedValueOnce(new Error("catalog unavailable"));
    await expect(pending).rejects.toThrow("catalog unavailable");
    expect(mocks.clients[0]!.end).toHaveBeenCalledOnce();
  });

  it("rejects an elevated setup role before any DDL", async () => {
    const pending = connectTestSchemaSetup();
    mocks.clients[0]!.query.mockResolvedValueOnce({
      rows: [
        {
          database: "isolated_test",
          role: "setup",
          host: "127.0.0.1",
          port: 5432,
          canCreate: true,
          elevated: true,
          ownsDatabase: false,
        },
      ],
    });
    await expect(pending).rejects.toThrow("before DDL");
    expect(mocks.clients[0]!.query).toHaveBeenCalledOnce();
    expect(mocks.clients[0]!.end).toHaveBeenCalledOnce();
    expect(mocks.clients[1]!.connect).not.toHaveBeenCalled();
  });
});
