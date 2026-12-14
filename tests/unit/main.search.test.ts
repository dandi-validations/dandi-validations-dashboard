// @vitest-environment jsdom
// Boots on a link to a search of the common issues (`?q=`), then drives the search: its dropdown,
// the URL that catches up with typing, the tabs that keep it, Back, and a tag that drops it.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MOCK_OLDER_TAG } from "../../src/lib/mockData";
import { bootMain, el, stubScrolling } from "./helpers/mainHarness";

const names = (): string[] =>
  [...el("issues-list").querySelectorAll(".issue-name")].map((name) => name.textContent ?? "");
const query = (): string | null => new URLSearchParams(window.location.search).get("q");
const options = (): HTMLElement[] => [...el("issue-search-suggestions").querySelectorAll<HTMLElement>("[role=option]")];

function type(text: string): void {
  const search = el<HTMLInputElement>("issue-search");
  search.value = text;
  search.setSelectionRange(text.length, text.length);
  search.dispatchEvent(new Event("input"));
}

beforeAll(async () => {
  await bootMain({ url: "?test&mock_data&view=issues&q=severity:warning+-dandisets:1", beforeImport: stubScrolling });
  await vi.waitFor(() => expect(el("issues-card").hidden).toBe(false));
});

describe("a search of the common issues in the URL", () => {
  it("opens with the search of the link", () => {
    expect(el<HTMLInputElement>("issue-search").value).toBe("severity:warning -dandisets:1");
    expect(names()).toEqual(["NWBI.check_units_resolution_is_set", "NWBI.check_electrodes_location_allen_ccf"]);
    expect(el<HTMLAnchorElement>("tab-grid").getAttribute("href")).toMatch(
      /view=grid&q=severity:warning\+-dandisets:1$/,
    );
  });

  it("suggests values with what they leave, and puts a clicked one in the search", async () => {
    type("severity:warning validator:");
    el("issue-search").dispatchEvent(new Event("focus"));
    expect(el("issue-search-suggestions").hidden).toBe(false);
    expect(options().map((option) => option.textContent)).toEqual(["validator:nwbinspector3 issues"]);
    expect(el("issue-search-suggestions").querySelector(".search-tip")?.textContent).toBe(
      "Commas take any of several, as in validator:pynwb,nwbinspector.",
    );
    options()[0].click();
    expect(el<HTMLInputElement>("issue-search").value).toBe("severity:warning validator:nwbinspector ");
    expect(el("issue-search-suggestions").hidden).toBe(true);
    expect(names().length).toBe(3);
    // The URL catches up once typing pauses, and the Issue Grid's tab, which shares the search, keeps it at
    // once; the Dandisets' tab, which has none, holds none.
    expect(el<HTMLAnchorElement>("tab-grid").getAttribute("href")).toMatch(
      /q=severity:warning\+validator:nwbinspector$/,
    );
    expect(el<HTMLAnchorElement>("tab-dandisets").getAttribute("href")).toBe("/?test&mock_data");
    await vi.waitFor(() => expect(query()).toBe("severity:warning validator:nwbinspector"));
  });

  it("keeps the search across the tabs, and Back brings back the one left", async () => {
    type("allen");
    el("tab-grid").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await vi.waitFor(() => expect(el("matrix-card").hidden).toBe(false));
    expect(query()).toBe("allen");
    expect(el<HTMLInputElement>("issue-search").value).toBe("allen");
    expect(el("matrix").querySelectorAll("tbody tr").length).toBe(1);

    type("");
    await vi.waitFor(() => expect(query()).toBe(null));
    window.history.back();
    await vi.waitFor(() => expect(el("issues-card").hidden).toBe(false));
    expect(el<HTMLInputElement>("issue-search").value).toBe("allen");
    expect(names()).toEqual(["NWBI.check_electrodes_location_allen_ccf"]);
  });

  it("puts an issue's tag in the search, and takes it out again", async () => {
    type("allen");
    const tag = (): HTMLButtonElement =>
      [...el("issues-list").querySelectorAll<HTMLButtonElement>(".issue-tag")].find((each) =>
        each.textContent?.endsWith("nwbinspector"),
      )!;
    tag().click();
    expect(el<HTMLInputElement>("issue-search").value).toBe("allen validator:nwbinspector");
    expect(tag().getAttribute("aria-pressed")).toBe("true");
    await vi.waitFor(() => expect(query()).toBe("allen validator:nwbinspector"));
    tag().click();
    expect(el<HTMLInputElement>("issue-search").value).toBe("allen");
    expect(tag().getAttribute("aria-pressed")).toBe("false");
  });

  it("notes a slip in a qualifier's name", () => {
    type("validatr:pynwb");
    expect(el("issue-search-note").hidden).toBe(false);
    expect(el("issue-search-note").textContent).toBe(
      "Searched validatr:pynwb as text, as no qualifier is validatr:. Did you mean validator:?",
    );
  });

  it("starts another tag's issues unsearched", async () => {
    type("allen");
    el("tags-toggle").click();
    const older = [...el("tags-table").querySelectorAll<HTMLAnchorElement>(".tag-link")].find(
      (link) => link.textContent === MOCK_OLDER_TAG,
    )!;
    older.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await vi.waitFor(() => expect(new URLSearchParams(window.location.search).get("tag")).toBe(MOCK_OLDER_TAG));
    await vi.waitFor(() => expect(el<HTMLInputElement>("issue-search").value).toBe(""));
    expect(query()).toBe(null);
  });
});
