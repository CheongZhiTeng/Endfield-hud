import { createRoot } from "react-dom/client";
import { Hud } from "./hud/Hud";
import { initialSettings } from "./hud/registry";

const element = document.getElementById("root");
if (element) {
  const app = createRoot(element);
  app.render(<Hud defaults={initialSettings} />);
  import.meta.hot?.dispose(() => app.unmount());
}

const perf = new URLSearchParams(location.search).get("perf");
if (perf === "60" || perf === "120") {
  void import("./hud/frameMonitor").then(({ monitor }) => {
    const dispose = monitor(perf === "120" ? 120 : 60);
    import.meta.hot?.dispose(dispose);
  });
}
