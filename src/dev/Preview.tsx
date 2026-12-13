import { createRoot } from "react-dom/client";
import { Hud } from "../hud/Hud";
import { initialSettings } from "../hud/registry";

const element = document.getElementById("root");
if (element) {
  const app = createRoot(element);
  app.render(<Hud defaults={initialSettings} />);
  import.meta.hot?.dispose(() => app.unmount());
}
