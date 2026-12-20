import { createRoot } from "react-dom/client";
import { Hud } from "../src/hud/Hud";
import { moduleRegistry, type Preferences, personalization } from "../src/hud/registry";

const demo: Preferences = {
  ...personalization,
  name: "Demo Operator",
  reduceMotion: false,
  links: {
    repos: "https://github.com/explore",
    youtube: "https://www.youtube.com/",
    spotify: "https://open.spotify.com/",
    hub: "https://example.org/",
    mail: "https://mail.google.com/",
  },
  modules: moduleRegistry.map(({ id }) => ({ id, enabled: true })),
};

const root = document.getElementById("root");
if (root) createRoot(root).render(<Hud defaults={demo} />);
