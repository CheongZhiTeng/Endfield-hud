if (import.meta.env.DEV) {
  if (new URLSearchParams(location.search).has("lab")) {
    void import("./dev/Lab");
  } else {
    void import("./dev/Preview");
  }
}
