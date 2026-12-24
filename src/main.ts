if (import.meta.env.DEV && new URLSearchParams(location.search).has("lab")) {
  void import("./dev/Lab");
} else if (new URLSearchParams(location.search).get("benchmark") === "1") {
  void import("./hud/QuickBench");
} else {
  void import("./App");
}
