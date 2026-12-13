interface Bindings {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

// Only the local development server exposes the synthetic navigation fixture.
export default {
  async fetch(request: Request, env: Bindings) {
    const url = new URL(request.url);
    const api = url.pathname === "/api" || url.pathname.startsWith("/api/");
    if (
      import.meta.env.DEV &&
      ["localhost", "127.0.0.1"].includes(url.hostname) &&
      !api &&
      ["GET", "HEAD"].includes(request.method)
    ) {
      return env.ASSETS.fetch(request);
    }
    return Response.json(
      { error: "Not found" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  },
};
