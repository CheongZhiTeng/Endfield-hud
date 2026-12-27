// Only the embedded benchmark uses temporary settings and synthetic records.
export const benchmarkSample =
  typeof window !== "undefined" &&
  window.parent !== window &&
  new URLSearchParams(location.search).get("benchmark") === "sample";
