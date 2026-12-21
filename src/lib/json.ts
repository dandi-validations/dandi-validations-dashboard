// Reading JSON whose shape is not known in advance.

/** Whether a value is a JSON object, which arrays and null are not. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The object a stored string holds, or an empty one where there is none or it cannot be read. */
export function parseRecord(text: string | null): Record<string, unknown> {
  if (text === null) return {};
  try {
    const data: unknown = JSON.parse(text);
    return isRecord(data) ? data : {};
  } catch {
    return {};
  }
}
