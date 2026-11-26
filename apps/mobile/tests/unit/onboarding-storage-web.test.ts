import {
  readOnboardingPreference,
  writeOnboardingCompletion,
} from "../../src/features/onboarding/storage.web";
import * as SecureStore from "expo-secure-store";

const key = "aat.companion.value.onboarding.v1";
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const values = new Map<string, string>();
const getItem = jest.fn((name: string) => values.get(name) ?? null);
const setItem = jest.fn((name: string, value: string) => {
  values.set(name, value);
});

beforeEach(() => {
  values.clear(); // Isolated in-memory test fixture, never user storage.
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { localStorage: { getItem, setItem } },
  });
});
afterAll(() => {
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else Reflect.deleteProperty(globalThis, "window");
});

test("web preference survives reads and uses only its non-secret key", async () => {
  expect(await readOnboardingPreference()).toBeNull();
  await writeOnboardingCompletion();
  expect(await readOnboardingPreference()).toBe("complete");
  expect(setItem).toHaveBeenCalledWith(key, "complete");
  expect(SecureStore.getItemAsync).not.toHaveBeenCalled();
  expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
});

test("unavailable browser storage rejects reads and writes without fallback", async () => {
  getItem.mockImplementationOnce(() => {
    throw new Error("Read denied");
  });
  await expect(readOnboardingPreference()).rejects.toThrow("Read denied");
  setItem.mockImplementationOnce(() => {
    throw new Error("Write denied");
  });
  await expect(writeOnboardingCompletion()).rejects.toThrow("Write denied");
  expect(values.size).toBe(0);
});

test("a blocked localStorage getter also rejects without touching native storage", async () => {
  Object.defineProperty(window, "localStorage", {
    get() {
      throw new Error("Storage blocked");
    },
  });
  await expect(readOnboardingPreference()).rejects.toThrow("Storage blocked");
  await expect(writeOnboardingCompletion()).rejects.toThrow("Storage blocked");
  expect(SecureStore.getItemAsync).not.toHaveBeenCalled();
  expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
});
