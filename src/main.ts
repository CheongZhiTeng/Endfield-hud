if (import.meta.env.DEV && new URLSearchParams(location.search).has("lab")) {
  void import("./dev/Lab");
} else {
  void import("./App");
}
