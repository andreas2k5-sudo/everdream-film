export function fundingNumbers(goal) {
  const raised = Number(goal.raisedMinor),
    target = Number(goal.targetMinor);
  if (
    !Number.isSafeInteger(raised) ||
    raised < 0 ||
    !Number.isSafeInteger(target) ||
    target < 100 ||
    goal.currency !== "USD"
  )
    throw Error("Invalid goal");
  return {
    raised,
    target,
    percent: Math.floor((raised / target) * 100),
    bar: Math.min(100, (raised / target) * 100),
    complete: raised >= target,
  };
}
export const money = (cents) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
export function signedCents(value) {
  if (typeof value !== "string" || !/^-?\d{1,8}(\.\d{1,2})?$/.test(value))
    throw Error("Enter a USD amount with up to two decimal places.");
  const negative = value.startsWith("-"),
    [whole, part = ""] = value.replace("-", "").split(".");
  const result =
    (Number(whole) * 100 + Number(part.padEnd(2, "0"))) * (negative ? -1 : 1);
  if (!result || Math.abs(result) > 100000000)
    throw Error("Enter a non-zero amount up to $1,000,000.");
  return result;
}
