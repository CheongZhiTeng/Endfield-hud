import { createRoot } from "react-dom/client";
import { Hud } from "../hud/Hud";

const element = document.getElementById("root");
if (element) {
  const app = createRoot(element);
  app.render(<Hud />);
  import.meta.hot?.dispose(() => app.unmount());
}
