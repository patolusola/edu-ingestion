// Today's date in Nigeria, as YYYY-MM-DD.
export function lagosDate(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
}