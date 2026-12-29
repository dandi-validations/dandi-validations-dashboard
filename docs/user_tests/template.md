# User Test Checklist

|            |         |
| ---------- | ------- |
| **Tester** | <enter> |
| **Date**   | <enter> |

A basic manual pass through the app before a release or after a significant change.
Run through this on the deployed site.
Copy this file to `docs/user_tests/<tester>.md`, fill it in, and open it as a PR titled `User test: <Tester>`.

## The overview

- [ ] The page loads the records from GitHub and opens on the newest capsule tag
- [ ] The capsule tags table matches [the records' summary](https://github.com/dandi-validations/dandi-validations-records#readme)
- [ ] Picking another tag, from the table or the picker, redraws everything below it and puts the tag in the URL
- [ ] The severity and validator toggles and the search filter the common issues and the grid together
- [ ] Opening a common issue lists the Dandisets that have it, and following one opens that Dandiset filtered to the issue
- [ ] Hovering a grid cell or a bar shows its figures; clicking a grid cell opens that Dandiset filtered to the issue
- [ ] The Dandisets table sorts by each column and finds a Dandiset by its ID
- [ ] The Dandisets tab's gear switches between the table and the grid of tiles, and sizes and colors the tiles

## One Dandiset

- [ ] The links to the DANDI Archive, Neurosift, the capsule and its results (`validation.jsonl`, or `validation.jsonl.gz` where only that is kept) all open the right page
- [ ] The full results load (a progress line shows for a large Dandiset), grouped by issue, each opening onto its messages and files
- [ ] "By asset" groups the same results by asset, each opening onto its results
- [ ] An NWB asset's "Open asset on Neurosift" link opens it in Neurosift
- [ ] A Dandiset whose results are not public says so and still lists its issues from the records
- [ ] A failed capsule says why it has no results
- [ ] The browser's Back button returns through each view, and "All Dandisets" returns to the Dandisets tab

## The Status tab

- [ ] The Status tab lists the jobs, with their states counted and their run times drawn
- [ ] Hovering a job shows its figures and capsule tag, and clicking it keeps them open, with links to its runs on GitHub
- [ ] A pinned run time tooltip's Dandiset links to its results

## Cross-cutting

- [ ] Reloading any view (its URL copied into a new tab) opens that same view, with its filters, order and open rows
- [ ] The app is usable in both light and dark OS/browser theme, and the header toggle flips between them
- [ ] Basic responsiveness: window resized narrower doesn't break layout or hide controls
- [ ] Loading the page shows no unexpected errors in the browser console
- [ ] Can navigate to all hyperlinks in the bottom-left, and "What's New" opens with the current version's entry

## Extra notes
