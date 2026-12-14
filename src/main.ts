import "./style.css";
import { initThemeToggle, initWhatsNew, renderVersion } from "@brain-bbqs/ui";
import changelog from "../CHANGELOG.md?raw";
import { createFetchText, SourceError, type FetchText } from "./lib/fetchText";
import { openFileCache } from "./lib/fileCache";
import { createMockSource, MOCK_CLOCK } from "./lib/mockData";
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
// The dashboard: the records, read from GitHub and kept between visits, or the stand-in a `?test`
// injection asks for, which keeps nothing.
// ---------------------------------------------------------------------------------------------

const injection = readTestInjection(window.location.search);

function source(): FetchText {
  if (injection?.freezeLoading) return () => new Promise<string>(() => {});
  if (injection?.loadError) return () => Promise.reject(new SourceError(INJECTED_LOAD_ERROR));
  if (injection?.mockData) return createMockSource();
  return createFetchText(openFileCache(() => window.indexedDB));
}

// Mock records keep a fixed clock, so no snapshot of them shows the time or zone of its run.
void createApp(els, source(), window, injection?.mockData ? MOCK_CLOCK : undefined).start();
