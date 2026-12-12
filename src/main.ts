import "./style.css";
import { initThemeToggle, initWhatsNew, renderVersion } from "@brain-bbqs/ui";
import changelog from "../CHANGELOG.md?raw";
import { fetchText, SourceError, type FetchText } from "./lib/fetchText";
import { createMockSource, mockReadTime } from "./lib/mockData";
import { THEME_KEY } from "./lib/settings";
import { INJECTED_LOAD_ERROR, readTestInjection } from "./lib/testInjection";
import { createApp } from "./ui/app";
import { getElements, getShell } from "./ui/elements";

const shell = getShell();
const els = getElements();

// ---------------------------------------------------------------------------------------------
// The shared shell: the footer version stamp, the "What's New" modal and the light/dark toggle.
// ---------------------------------------------------------------------------------------------

renderVersion(shell.versionIndicator, __APP_VERSION__);

initWhatsNew(els.whatsNew, { changelog });

// The inline script in index.html already applied any stored theme override before first paint,
// so the toggle only has to flip and persist it, under the key that script reads.
initThemeToggle(shell.themeToggle, { storageKey: THEME_KEY });

// ---------------------------------------------------------------------------------------------
// The dashboard: the records, read from GitHub, or the stand-in a `?test` injection asks for.
// ---------------------------------------------------------------------------------------------

const injection = readTestInjection(window.location.search);

function source(): FetchText {
  if (injection?.freezeLoading) return () => new Promise<string>(() => {});
  if (injection?.loadError) return () => Promise.reject(new SourceError(INJECTED_LOAD_ERROR));
  if (injection?.mockData) return createMockSource();
  return fetchText;
}

// Mock records are read at a fixed time, so no snapshot of them shows the clock of its run.
void createApp(els, source(), window, injection?.mockData ? mockReadTime : undefined).start();
