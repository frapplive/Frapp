import { vi } from "vitest";

// No test runner has a keychain, and the module throws as it loads without
// one: a member's density reads as the default, as in the phone's web build.
// `@repo/ui` sets its suite up with this file too: its phone drawings load the
// same module.
vi.mock("expo-secure-store", () => ({ getItem: () => null }));
