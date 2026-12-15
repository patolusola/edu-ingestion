const LAGOS = "Africa/Lagos";

// Today's date in Nigeria, as YYYY-MM-DD.
export const todayInLagos = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: LAGOS }).format(new Date());

// Before noon in Nigeria → morning register, otherwise afternoon.
export function currentPeriod(): "morning" | "afternoon" {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: LAGOS, hour: "2-digit", hourCycle: "h23" }).format(new Date()),
  );
  return hour < 12 ? "morning" : "afternoon";
}