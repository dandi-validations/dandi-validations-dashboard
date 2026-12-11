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
- [ ] The severity toggles, the search and the validator picker filter the common issues and the grid together
- [ ] Opening a common issue lists the Dandisets that have it, and following one opens that Dandiset filtered to the issue
- [ ] Hovering a grid cell or a bar shows its figures; clicking a grid cell opens that Dandiset filtered to the issue
- [ ] The Dandisets table sorts by each column and finds a Dandiset by its ID

## One Dandiset

- [ ] The links to the DANDI Archive, the capsule, its `validation.jsonl` and its run all open the right page
- [ ] The full results load (a progress line shows for a large Dandiset), grouped by issue, each opening onto its messages and files
- [ ] "By file" groups the same results by file, each opening onto its results
- [ ] A file's "Folder on DANDI" and "Neurosift" links open that file's folder and the file itself
- [ ] A Dandiset whose results are not public says so and still lists its issues from the records
- [ ] A failed capsule says why it has no results
- [ ] The browser's Back button returns through each view, and "All Dandisets" returns to the overview

## Cross-cutting

- [ ] Reloading any view (its URL copied into a new tab) opens that same view
- [ ] The app is usable in both light and dark OS/browser theme, and the header toggle flips between them
- [ ] Basic responsiveness: window resized narrower doesn't break layout or hide controls
- [ ] Loading the page shows no unexpected errors in the browser console
- [ ] Can navigate to all hyperlinks in the bottom-left, and "What's New" opens with the current version's entry

## Extra notes
