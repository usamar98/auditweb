export const initialScenario = {
  spend: 3000,
  cpc: 5,
  current: 2,
  proposed: 3,
  close: 25,
  value: 1000,
};
export type Scenario = typeof initialScenario;
export function calculateRoi({
  spend,
  cpc,
  current,
  proposed,
  close,
  value,
}: Scenario) {
  if (
    ![spend, cpc, current, proposed, close, value].every(
      (n) => Number.isFinite(n) && n >= 0,
    ) ||
    cpc === 0 ||
    [current, proposed, close].some((n) => n > 100)
  )
    return null;
  const clicks = spend / cpc,
    leads = (clicks * current) / 100,
    improved = (clicks * proposed) / 100,
    extra = improved - leads,
    customers = (extra * close) / 100;
  return {
    clicks,
    leads,
    improved,
    extra,
    customers,
    revenue: customers * value,
  };
}
