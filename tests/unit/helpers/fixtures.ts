// Small excerpts of the real records (the summary, three rows of a tag's capsules, the first rows of
// its common issues and its state, and a sample of a capsule's results), kept under tests/fixtures.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export const fixture = (name: string): string => readFileSync(resolve(process.cwd(), "tests/fixtures", name), "utf-8");

export const REAL_TAG = "d0.82.0s0.14.0n0.7.2p4.2.0h6.2.0b3.0.2v0.12.0";
