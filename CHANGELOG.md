# Changelog

## 0.16.0

#### 🚀 Enhancement

- Kept the details of a square of the Status tab's grid open on a click, with links to its runs, and named the latest run's capsule tag ([#38](https://github.com/dandi-validations/dandi-validations-dashboard/pull/38))

## 0.15.5

#### 🏠 Internal

- Corrected comments, guidance and the user test checklist that no longer matched the app ([#37](https://github.com/dandi-validations/dandi-validations-dashboard/pull/37))

## 0.15.4

#### 🏠 Internal

- Kept the tile slider's range, the search qualifiers and the job state tiles each in one place ([#36](https://github.com/dandi-validations/dandi-validations-dashboard/pull/36))

## 0.15.3

#### 🏠 Internal

- Shared helpers for repeated code, and took three from the BBQS utilities package ([#35](https://github.com/dandi-validations/dandi-validations-dashboard/pull/35))

## 0.15.2

#### 🏠 Internal

- Checked that both dark themes match and raised the test coverage floor ([#34](https://github.com/dandi-validations/dandi-validations-dashboard/pull/34))

## 0.15.1

#### 🏠 Internal

- Removed code, styles and settings that nothing used ([#33](https://github.com/dandi-validations/dandi-validations-dashboard/pull/33))

## 0.15.0

#### 🚀 Enhancement

- Linked the Dandisets that a pinned run time tooltip on the Status tab names to their results ([#30](https://github.com/dandi-validations/dandi-validations-dashboard/pull/30))

## 0.14.1

#### 🐛 Bug Fix

- Linked a capsule's results to `validation.jsonl.gz` on GitHub where they are too large to keep uncompressed, as the plain file's link found nothing there ([#28](https://github.com/dandi-validations/dandi-validations-dashboard/pull/28))

## 0.14.0

#### 🚀 Enhancement

- Led each validator's, tool's and standard's name with its project's icon, and each severity tag with its color, on the toggles, tags and versions ([#27](https://github.com/dandi-validations/dandi-validations-dashboard/pull/27))

#### 🐛 Bug Fix

- Gave the issue search a full-width row over the severity and validator toggles, which no longer jump between rows as filtering changes their counts ([#27](https://github.com/dandi-validations/dandi-validations-dashboard/pull/27))

## 0.13.0

#### 🚀 Enhancement

- Replaced the validator dropdown with a row of toggles like the severities', and made both rows count only the issues the other filters leave, disabling those with none ([#26](https://github.com/dandi-validations/dandi-validations-dashboard/pull/26))

## 0.12.0

#### 🚀 Enhancement

- Counted nwbinspector's issues as the NWB standard's, so they carry its tag and `standard:NWB` finds them ([#24](https://github.com/dandi-validations/dandi-validations-dashboard/pull/24))

## 0.11.0

#### 🚀 Enhancement

- Made the severity toggles beside the issue search add to its `severity:` term, as an issue's tags now do, and ignored a repeated `severity:`, `validator:` or `standard:` term ([#25](https://github.com/dandi-validations/dandi-validations-dashboard/pull/25))

## 0.10.0

#### 🚀 Enhancement

- Redrew a Dandiset's page as a split view: its issues or assets listed beside the one picked, under a bar of what the run was and found ([#23](https://github.com/dandi-validations/dandi-validations-dashboard/pull/23))

## 0.9.0

#### 🚀 Enhancement

- Kept every view's filters, order, layout, grid settings and open rows in its URL, so a reload or a shared link shows it as it was ([#22](https://github.com/dandi-validations/dandi-validations-dashboard/pull/22))

## 0.8.0

#### 🚀 Enhancement

- Sized the Status tab's grid of jobs from a gear's slider, kept between visits, in place of Ctrl and the wheel ([#19](https://github.com/dandi-validations/dandi-validations-dashboard/pull/19))

## 0.7.0

#### 🚀 Enhancement

- Showed the Dandisets as a grid of tiles set up from a gear, counted those with errors, colored statuses apart from severities, and dropped Critical, which never occurs ([#15](https://github.com/dandi-validations/dandi-validations-dashboard/pull/15))

## 0.6.0

#### 🚀 Enhancement

- Downloaded the records and results gzipped where they are published so, and kept them in the browser between visits, so a return visit downloads only what changed ([#16](https://github.com/dandi-validations/dandi-validations-dashboard/pull/16))

## 0.5.0

#### 🚀 Enhancement

- Added a hint under the common issues' search suggestions on excluding a term, quoting a phrase, taking several values or typing a count ([#18](https://github.com/dandi-validations/dandi-validations-dashboard/pull/18))

## 0.4.1

#### 🐛 Bug Fix

- Raised the contrast of links, pressed buttons, the severity bar's labels and empty severity filters to at least 4.5:1 in both themes ([#17](https://github.com/dandi-validations/dandi-validations-dashboard/pull/17))

## 0.4.0

#### 🚀 Enhancement

- Added qualifiers such as `severity:error` or `dandisets:>10` to the common issues' search, suggested as you type, set by clicking an issue's tags, and kept in the URL ([#13](https://github.com/dandi-validations/dandi-validations-dashboard/pull/13))

## 0.3.0

#### 🚀 Enhancement

- Added a Status tab of every Dandiset's validation jobs on a grid over time, with their run times; the Dandisets tab drops its run times and its peak memory total ([#8](https://github.com/dandi-validations/dandi-validations-dashboard/pull/8))

## 0.2.1

#### 🚀 Enhancement

- Restyled the header after the usage page: the logo without its white disc and a teal "DANDI", linking to the DANDI Archive, then "Validations" in grey ([#6](https://github.com/dandi-validations/dandi-validations-dashboard/pull/6))

## 0.2.0

#### 🚀 Enhancement

- Moved the capsule tag's tool versions, each linking to its GitHub repository, to the top of the page, with a dropdown to pick another tag ([#4](https://github.com/dandi-validations/dandi-validations-dashboard/pull/4))

## 0.1.1

#### 🐛 Bug Fix

- Removed the always-empty Critical column from the capsule tags table ([#5](https://github.com/dandi-validations/dandi-validations-dashboard/pull/5))

## 0.1.0

#### 🚀 Enhancement

- Created the dashboard, styled after DANDI's usage page: pick a capsule tag, then browse its Dandisets, common issues and an issue grid sortable by Dandiset ID, issues or results ([#1](https://github.com/dandi-validations/dandi-validations-dashboard/pull/1))
