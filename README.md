<p align="center">
  <img src="src/assets/dandi-validations-logo.svg" width="160" alt="DANDI Validations logo"/>
  <h1 align="center">DANDI Validations (Dashboard)</h1>
  <p align="center">
    <a href="https://codecov.io/github/dandi-validations/dandi-validations-dashboard?branch=main"><img src="https://codecov.io/github/dandi-validations/dandi-validations-dashboard/coverage.svg?branch=main" alt="codecov"></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-yellow.svg" alt="License: MIT"></a>
    <a href="https://github.com/prettier/prettier"><img alt="code style: prettier" src="https://img.shields.io/badge/code_style-prettier-ff69b4.svg?style=flat"></a>
  </p>
  <p align="center">
    <a href="https://github.com/dandi-validations/dandi-validations-dashboard/actions/workflows/chromatic-storybook.yml"><img src="https://github.com/dandi-validations/dandi-validations-dashboard/actions/workflows/chromatic-storybook.yml/badge.svg" alt="Chromatic (Storybook)"></a>
    <a href="https://github.com/dandi-validations/dandi-validations-dashboard/actions/workflows/chromatic-playwright.yml"><img src="https://github.com/dandi-validations/dandi-validations-dashboard/actions/workflows/chromatic-playwright.yml/badge.svg" alt="Chromatic (Playwright)"></a>
    <a href="https://github.com/dandi-validations/dandi-validations-dashboard/actions/workflows/daily-link-checker.yml"><img src="https://github.com/dandi-validations/dandi-validations-dashboard/actions/workflows/daily-link-checker.yml/badge.svg" alt="Daily link checker"></a>
  </p>
</p>

The dashboard which summarizes the results of all [DANDI Validations](https://github.com/dandi-validations): how the Dandisets of the [DANDI Archive](https://dandiarchive.org) fare under `dandi validate`, capsule tag by capsule tag.

**[Open the dashboard](https://dandi-validations.github.io/dandi-validations-dashboard/)**

---

Built & maintained by the [Center for Open Neuroscience](https://centerforopenneuroscience.org).

## What it shows

Every row of the records' [`summary.tsv`](https://github.com/dandi-validations/dandi-validations-records/blob/summary/summary.tsv) sits at the top of the page, with each tag's capsules by status, the share with errors, results by severity, and the share of assets with issues; picking a row picks the tag that every tab below is about.
The tabs, as on DANDI Compute's page:

- **Dandisets**, where the page opens: the tag at a glance, over every capsule of the tag, as a grid of a tile each or as a table, sortable by results, assets with issues and memory.
  A tag of fewer than 50 Dandisets opens on the table and a larger one on the grid, until the switch picks one; the grid holds the hundreds a tag has on a screen or two, each tile colored by its worst severity, its share of assets with issues or its capsule's status, named on hover and opening the Dandiset.
  The gear beside the search sets the order, in either layout, and with the grid the tiles' size (labelling each with its Dandiset once there is room) and their coloring; the browser keeps the layout and the grid's settings for the next visit.
- **Issue Grid**: the most common issues, with the same filters as the Common Issues tab, against every Dandiset, shaded by the share of the Dandiset's assets with the issue.
- **Common Issues** of the tag, from its `common_issues.tsv`: each issue with the share of Dandisets that have it, filterable by severity, validator and text, searchable with qualifiers such as `validator:pynwb dandisets:>10` (suggested as you type, set by clicking an issue's severity, validator and standard tags, and kept in the URL as `q`), and opening onto the Dandisets that have it.
- **One Dandiset**, opened from any of them: what its capsule's run was and found, then its full results, read from its `derivatives/validation.jsonl`, as a list of its issues or of its assets beside the one picked, with each issue's messages and assets, a box to filter those assets, and a link to open each NWB asset in Neurosift.
  On a narrow screen the one picked opens under itself in the list.
  Where a capsule's results are not public, it shows the counts the records keep instead.

- **Status**, which is about no capsule tag: every job of the Validate workflow of every Dandiset repository, each on its own GitHub Actions runner, over the last 24 hours, 7 days or all time, with their totals and the distribution of their run times, and a gear whose slider sizes the grid's squares, kept between visits.
  The jobs are a grid of every Dandiset by time, as GitHub draws its calendar of contributions: a block an hour, a day or a week, the oldest on the left, and every Dandiset a square at the same place in each, running, queued, succeeded, failed or cancelled.
  The Dandisets are in order of identifier, each named by its square on hover; the latest 30 blocks are shown, with earlier ones a click away.
  A column of the run times names its Dandisets on hover, and stays open on a click, to be copied.
  It reads the jobs again every 5 minutes while it is open; each square gives its jobs' times on hover, with the latest run's capsule tag where it formed a capsule, and a click keeps that open, with links to the runs on GitHub.

Every view is a URL that holds where it is and how it is set up, so that it can be reloaded, bookmarked or linked to as it stands:

| View                            | Its parameters                                                                                                                                                                                                                            |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Any view of a capsule tag       | `tag`, or the newest when left out                                                                                                                                                                                                        |
| Dandisets, where the page opens | `layout` (`grid` or `table`), `tile` (the tiles' size in pixels), `color` (`share` or `status`), `sort` (a column, after a `-` for the greatest first, as in `sort=-assets`) and `find`                                                   |
| Issue Grid (`view=grid`)        | the issue filters, `q` (the search), `severity` and `validator` (those shown, as in `error,warning` or `pynwb,nwbinspector`, or `none`), and `sort` (`issues` or `results`)                                                               |
| Common Issues (`view=issues`)   | the issue filters, `sort` (`results`, `files`, `severity` or `dandisets`, after a `-` for the most first), `shown=all`, and `open` once for each issue open                                                                               |
| One Dandiset (`dandiset=…`)     | `issue` (the one issue shown), `group=file`, the issue filters, `shown` (how many are listed), `open` (the issue picked, or the asset by its path, `.` for the Dandiset as a whole) and `find` (what that issue's assets are filtered to) |
| Status (`view=status`)          | `range` (`day` or `week`), `find`, `state` (those shown, as in `failed,running`, or `none`), `cell` (the cells' size in pixels) and `shown` (how many hours, days or weeks)                                                               |

A URL leaves out every setting at its default, and anything it holds that a view cannot use is dropped from it.
Setting a control rewrites the URL in place, while following a link to another view adds that view to the browser's history, set up as it was last left.
The Dandisets' layout, tile size and coloring and the Status tab's cell size are also kept in the browser: a URL without one shows the one kept, and a URL with one shows it without keeping it.
Menus, tooltips and the search's suggestions, which close at the next click, are not kept.

## Where the data comes from

Nothing is built in: the page reads the public records from GitHub in the browser each time it loads, so it is as current as the records themselves, which the [**Collect records**](https://github.com/dandi-validations/dandi-validations-records/actions/workflows/collect_records.yml) workflow refreshes every 6 hours.
The jobs are too many repositories for a browser to ask GitHub about without a token, so the [**Watch jobs**](https://github.com/dandi-validations/dandi-validations-records/actions/workflows/watch_jobs.yml) workflow lists every one there has been into one file every 6 hours.

| What                                      | Where                                                                                                                                                                       |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One row per capsule tag                   | `summary.tsv` on the `summary` branch of [dandi-validations-records](https://github.com/dandi-validations/dandi-validations-records)                                        |
| A tag's capsules, issues and their counts | `capsules.tsv`, `common_issues.tsv` and `capsule_issues.jsonl` on that tag's branch of the records                                                                          |
| A capsule's results                       | `derivatives/validation.jsonl` on the tag's branch of the Dandiset's own repository, e.g. [000008](https://github.com/dandi-validations/000008)                             |
| Every job there has been                  | `jobs.json` on the `jobs` branch of the records, described in their [`docs/jobs.md`](https://github.com/dandi-validations/dandi-validations-records/blob/main/docs/jobs.md) |

Each file is read gzipped, from the copy with `.gz` added to its name, where the records say there is one: a tag's `manifest.json` lists the copies of its files with the SHA-256 of each, and `capsules.tsv` gives the SHA-256 of each capsule's results and whether they are gzipped too.
The page keeps what it read in the browser's IndexedDB under that SHA-256, up to 64 MiB, the copies used longest ago dropped first, and reads it from there for as long as the records give the same SHA-256.
So a return visit downloads the summary and the manifest, and little else until the records change.
Branches and capsules written before the records had copies are read plain.

Issues are grouped the way the records' [`code/common_issues.py`](https://github.com/dandi-validations/dandi-validations-records/blob/main/code/common_issues.py) groups them (see `issueName` in `src/lib/results.ts`), so an issue in one Dandiset's results is the same issue as in the common issues.

## Development

A single-page, backend-free app built with Vite and TypeScript, styled after DANDI's [usage page](https://github.com/dandi/usage-page) on the tooling of the [BBQS web app template](https://github.com/brain-bbqs/bbqs-web-app-template) and its [`@brain-bbqs/*` packages](https://github.com/brain-bbqs/bbqs-web-components); `AGENTS.md` holds its conventions.

```bash
npm ci
npm run dev              # the app, with hot reload
npm run storybook        # the component stories
npm test                 # unit tests (add `:coverage`, or `:watch`)
npm run test:integration # Playwright, against a fresh build
npm run lint && npm run typecheck
```

Set `PLAYWRIGHT_CHROMIUM_PATH` to reuse a browser already on the machine instead of `npx playwright install`.
`?test&mock_data` runs the page on made-up records with no request to GitHub; [`docs/README.md`](docs/README.md) lists every such injection.

Pushes to `main` deploy to GitHub Pages from the `gh-pages` branch, and each pull request gets a preview under `pr-preview/`.
