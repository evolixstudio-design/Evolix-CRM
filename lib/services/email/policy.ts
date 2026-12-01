/** Customer sending requires both a production environment and an explicit owner-configured switch. */
export function controlledEmailMode(): boolean {
  return process.env.APP_ENV !== "production" || process.env.SENDCOREX_TRANSACTIONAL_ENABLED !== "true";
}
export function emailDailyLimit(): number {
  const controlled = controlledEmailMode();
  const value = Number((controlled ? process.env.SENDCOREX_TEST_DAILY_LIMIT : process.env.SENDCOREX_DAILY_LIMIT) || (controlled?"1":"100"));
  return Number.isSafeInteger(value) && value >= 1 && value <= (controlled ? 5 : 100) ? value : 0;
}
