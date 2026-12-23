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
if (perf && ["60", "120", "144", "165", "240"].includes(perf)) {
  void import("./hud/frameMonitor").then(({ monitor }) => {
    const dispose = monitor(Number(perf) as import("./hud/frameMonitor").Target);
    import.meta.hot?.dispose(dispose);
  });
}
