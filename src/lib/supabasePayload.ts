export function stripUndefined<T extends Record<string, unknown>>(payload: T): T {
  return Object.fromEntries(
    Object.entries(payload).filter(([, value]) => value !== undefined),
  ) as T;
}

export function isPostgrestMissingColumn(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const details = error as { code?: unknown; message?: unknown };
  return details.code === "PGRST204" ||
    (typeof details.message === "string" &&
      /column .*schema cache|schema cache.*column/i.test(details.message));
}

export function withoutStopCoordinates<T extends Record<string, unknown>>(payload: T) {
  return Object.fromEntries(
    Object.entries(payload).filter(([key]) => key !== "lat" && key !== "lng"),
  ) as Omit<T, "lat" | "lng">;
}
