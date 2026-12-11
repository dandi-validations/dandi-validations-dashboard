// Live smoketest URL params (`?test&...`), the scheme every BBQS companion app shares (see
// docs/README.md): a link pasted into the deployed dashboard's address bar drives it into a
// specific, real state with no network call, so a person can eyeball each state live and the
// Playwright specs (the Chromatic snapshots above all) can reach the same states without stubbing.
//
// This module only *parses* the query string into a plan; main.ts substitutes the fake at the
// one point the real code would otherwise read the records from GitHub. `?test` alone is a no-op.
// Nothing here writes to localStorage.

/** What one `?test&...` URL asks the dashboard to fake. */
export interface TestInjection {
  /** Serves made-up records (see lib/mockData.ts) in place of GitHub's. */
  mockData: boolean;
  /** Leaves the records loading forever, so the loading card can be looked at. */
  freezeLoading: boolean;
  /** Fails to load the records, so the error card and its retry can be looked at. */
  loadError: boolean;
}

export function readTestInjection(search: string): TestInjection | null {
  const params = new URLSearchParams(search);
  if (!params.has("test")) return null;
  return {
    mockData: params.has("mock_data"),
    freezeLoading: params.has("freeze_loading"),
    loadError: params.has("load_error"),
  };
}

/** Whether an injection replaces the records at all (bare `?test` does not). */
export function fakesRecords(injection: TestInjection | null): boolean {
  return Boolean(injection && (injection.mockData || injection.freezeLoading || injection.loadError));
}

/** Names the fake, so the error card is never mistaken for a real outage. */
export const INJECTED_LOAD_ERROR = "Test injection: the records could not be loaded.";
