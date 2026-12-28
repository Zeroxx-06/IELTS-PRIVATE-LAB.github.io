import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

// Unmount React trees between tests.
afterEach(() => {
  cleanup();
});

// jsdom does not implement window.matchMedia — provide a minimal stub.
// Individual tests can override it if they need specific breakpoints.
if (typeof window !== "undefined") {
  const stub = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: stub,
  });

  // jsdom throws "Not implemented" for scrollTo.
  window.scrollTo = () => {};
}
