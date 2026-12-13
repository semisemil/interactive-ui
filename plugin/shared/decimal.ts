// Keep the significant digits as text. For example, .00120 and 12e-4
// both have digits "12" and the same decimal point position (-2).
function decimalParts(text: string) {
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(text.trim());
  if (!match || (!match[2] && !match[3])) return;
  const [, sign, whole, fraction = "", exponent = "0"] = match;
  const digits = (whole + fraction).replace(/^0+/, "");
  if (!digits) return { sign: 0, point: 0, digits: "" };
  let end = digits.length;
  while (digits[end - 1] === "0") end--;
  return {
    sign: sign === "-" ? -1 : 1,
    point: digits.length - fraction.length + Number(exponent),
    digits: digits.slice(0, end),
  };
}

export function compareDecimalText(left: string, right: string): number | undefined {
  const a = decimalParts(left), b = decimalParts(right);
  if (!a || !b) return;
  if (a.sign !== b.sign) return a.sign - b.sign;
  if (a.point !== b.point) return a.sign * (a.point < b.point ? -1 : 1);
  if (a.digits === b.digits) return 0;
  return a.sign * (a.digits < b.digits ? -1 : 1);
}

// Compare with the decimal spelling used for delivery, not the binary
// fraction. Ordinary decimals such as 0.1 must still be accepted.
export function decimalNumber(value: unknown): number | "inexact" | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value !== "string") return;
  const number = Number(value);
  if (!Number.isFinite(number)) return decimalParts(value) ? "inexact" : undefined;
  const rendered = String(number);
  if (rendered === value) return number;
  const order = compareDecimalText(value, rendered);
  if (order === undefined) return;
  return order === 0 ? number : "inexact";
}
