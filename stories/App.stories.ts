// Loaded via Vite's `?raw` import so this story always mirrors the real markup in index.html
// instead of a hand-maintained copy that can drift out of sync.
import indexHtml from "../index.html?raw";

// Injected by configs/storybook/main.ts, the same way vite.config.ts injects it for the real app.
declare const __APP_VERSION__: string;

interface AppStoryOptions {
  loadError?: boolean;
}

// Mirrors what main.ts shows when the records cannot be read (see showLoadError in ui/app.ts).
// Storybook runs none of the app's script, so the story fills in the same elements by hand.
function applyLoadError(wrapper: HTMLElement): void {
  const title = wrapper.querySelector("#load-title");
  if (title) title.textContent = "The records could not be loaded";
  wrapper.querySelector("#load-progress")?.parentElement?.setAttribute("hidden", "");
  wrapper.querySelector("#load-status")?.setAttribute("hidden", "");
  const error = wrapper.querySelector("#load-error");
  if (error) {
    error.textContent = "GitHub could not be reached. Check the connection and try again.";
    error.removeAttribute("hidden");
  }
  wrapper.querySelector("#retry-load-btn")?.removeAttribute("hidden");
}

function buildApp({ loadError = false }: AppStoryOptions = {}): HTMLElement {
  const doc = new DOMParser().parseFromString(indexHtml, "text/html");
  // The app's own <script type="module"> wires up real behavior; Storybook only needs the static
  // markup for a visual snapshot of each state.
  doc.body.querySelectorAll("script").forEach((s) => s.remove());
  const wrapper = document.createElement("div");
  wrapper.innerHTML = doc.body.innerHTML;
  // Mirrors the one line of main.ts that runs before anything is loaded; without it the footer's
  // version link would render as an empty (invisible) anchor in the snapshots.
  const version = wrapper.querySelector("#version-indicator");
  if (version) version.textContent = `v${__APP_VERSION__}`;
  // The sweep is the one moving part of the page; a snapshot holds it still.
  wrapper.querySelector("#load-progress")?.classList.remove("indeterminate");
  if (loadError) applyLoadError(wrapper);
  return wrapper;
}

export default {
  title: "App",
};

export const Default = {
  name: "Default (loading the records)",
  render: () => buildApp(),
};

export const LoadError = {
  name: "The records could not be loaded",
  render: () => buildApp({ loadError: true }),
};
