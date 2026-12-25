import { vi } from "vitest";

// No test runner has a keychain, and the module throws as it loads without
// one: a member's density reads as the default, as in the phone's web build.
vi.mock("expo-secure-store", () => ({ getItem: () => null }));
