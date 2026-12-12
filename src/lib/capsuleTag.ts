// A capsule tag is the tag of the dandi-validation image, which spells out the version of each
// validator it carries, followed by the version of DANDI Validations that formed the capsule:
// `d0.82.0s0.14.0n0.7.2p4.2.0h6.2.0b3.0.2v0.12.0` is dandi 0.82.0, dandischema 0.14.0, and so on.

/** The tools each letter of a tag names, in the order the image spells them. */
export const TAG_COMPONENTS: Readonly<Record<string, string>> = {
  d: "dandi",
  s: "dandischema",
  n: "nwbinspector",
  p: "pynwb",
  h: "hdmf",
  b: "bids-validator",
  v: "dandi-validations",
};

export interface TagComponent {
  /** The tool, or the letter itself for one this dashboard does not know. */
  name: string;
  version: string;
}

const COMPONENT = /-?([a-z])(\d+(?:\.\d+)*)/y;

/** The tools and versions a capsule tag names, or null for a tag that does not spell them. */
export function parseCapsuleTag(tag: string): TagComponent[] | null {
  const components: TagComponent[] = [];
  COMPONENT.lastIndex = 0;
  while (COMPONENT.lastIndex < tag.length) {
    const match = COMPONENT.exec(tag);
    if (match === null) return null;
    components.push({ name: TAG_COMPONENTS[match[1]] ?? match[1], version: match[2] });
  }
  return components.length > 0 ? components : null;
}

/** The version of DANDI Validations a tag ends with, e.g. `v0.12.0`, or null. */
export function codebaseVersion(tag: string): string | null {
  const match = /v(\d+(?:\.\d+)*)$/.exec(tag);
  return match ? `v${match[1]}` : null;
}

/** The capsule tag at the end of a capsule's directory name, `pipeline-{pipeline}_tag-{tag}`. */
export function tagOfCapsule(capsule: string): string | null {
  const match = /_tag-([A-Za-z0-9_.+-]+)$/.exec(capsule);
  return match ? match[1] : null;
}
