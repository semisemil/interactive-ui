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

// Preserve the precision of a preset's initial value on its slider grid.
export function decimalStep(value: number) {
  const parts = decimalParts(String(value));
  if (!parts) throw Error("Expected a finite slider value");
  return Number("1e-" + Math.max(0, parts.digits.length - parts.point));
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

// Prices such as 150000.02 lose a tick when we subtract 150000 in binary.
// Every finite JS number has a decimal spelling with at most 324 fractional
// places. Slider grids use this common scale.
const places = 324;
function units(value: number) {
  const {sign, digits, point} = decimalParts(String(value))!;
  return BigInt(sign) * BigInt(digits.padEnd(point + places, "0"));
}

// Distances need not fit a JS number, even when both endpoints do.
export function decimalDistance(to:number,from:number) {
  return units(to)-units(from);
}

function fromUnits(value: bigint, scale = places) {
  return Number(`${value}e${-scale}`);
}

const unaryOperators=new Set(["abs","floor","ceil","not"]);
const binaryOperators=new Set(["+","-","*","/","min","max","mod","round","<","<=","==","!=",">=",">","and","or"]);
export function arithmeticArity(op:string) {
  return unaryOperators.has(op)?1:binaryOperators.has(op)?2:0;
}
export type Calculation = number | [string, Calculation] | [unknown, Calculation, Calculation] | ["if", Calculation, Calculation, Calculation];

// Keep the decimal operands as fractions throughout the bounded expression.
// Rounding even one intermediate division changes e.g. (0.1 / 3) * 3.
function fraction(value: Calculation): [bigint, bigint] {
  if (typeof value === "number") {
    if (Number.isSafeInteger(value)) return [BigInt(value), 1n];
    if (!Number.isFinite(value)) return [0n, 0n];
    const { sign, digits, point } = decimalParts(String(value))!;
    const n = BigInt(sign) * BigInt(digits), scale = digits.length - point;
    return scale > 0 ? [n, 10n ** BigInt(scale)] : [n * 10n ** BigInt(-scale), 1n];
  }
  if(value.length===4){
    const [a,b]=fraction(value[1]);
    return b?fraction(a?value[2]:value[3]):[0n,0n];
  }
  return operate(String(value[0]),fraction(value[1]),value.length===3?fraction(value[2]):undefined);
}

type Pair=[bigint,bigint];
function operate(op:string,[a,b]:Pair,right?:Pair):Pair{
  if(!right) {
    if(!b)return [0n,0n];
    const negative=(a<0n)!==(b<0n),part=a%b!==0n;
    switch(op){
      case "abs":return [negative?-a:a,b];
      case "floor":return [a/b-(negative&&part?1n:0n),1n];
      case "ceil":return [a/b+(!negative&&part?1n:0n),1n];
      case "not":return [a?0n:1n,1n];
      default:throw Error("Unsupported arithmetic operator");
    }
  }
  const [c,d]=right;
  switch (op) {
    case "+": return b === d ? [a+c, b] : [a*d + b*c, b*d];
    case "-": return b === d ? [a-c, b] : [a*d - b*c, b*d];
    case "*": return [a*c, b*d];
    case "/": return d === 0n ? [0n, 0n] : b === d ? [a, c] : [a*d, b*c];
    case "mod": {
      // Euclidean remainder, only for integer operands and a positive period.
      if(!b || !d || a%b || c%d || c/d<=0n)return [0n,0n];
      const period=c/d;
      return [((a/b)%period+period)%period,1n];
    }
    case "round": {
      if(!b || !d || c%d || c/d<0n || c/d>100n)return [0n,0n];
      const scale=10n**(c/d), n=(a<0n?-a:a)*scale, denominator=b<0n?-b:b;
      // Round ties away from zero in decimal, before converting to Number.
      const rounded=(2n*n+denominator)/(2n*denominator);
      return [(a<0n)===(b<0n)?rounded:-rounded,scale];
    }
    case "and": case "or":
      if(!b||!d)return [0n,0n];
      return [(op==="and" ? a&&c : a||c) ? 1n : 0n,1n];
    case "min": case "max": case "<": case ">": case "<=": case ">=": case "==": case "!=": {
      if (!b || !d) return [0n, 0n];
      // Division can leave a negative denominator. Compare before rounding either fraction.
      const delta = (b < 0n) === (d < 0n) ? a*d - b*c : b*c - a*d;
      if (op === "min") return delta <= 0n ? [a,b] : [c,d];
      if (op === "max") return delta >= 0n ? [a,b] : [c,d];
      const match = op === "<" ? delta < 0n : op === ">" ? delta > 0n :
        op === "<=" ? delta <= 0n : op === ">=" ? delta >= 0n : op === "!=" ? delta !== 0n : delta === 0n;
      return [match ? 1n : 0n, 1n];
    }
    default: throw Error("Unsupported arithmetic operator");
  }
}

export function decimalResult(expression: Calculation): number {
  if (typeof expression === "number") return expression;
  return approximate(fraction(expression));
}

// An intermediate decimal never crosses the wire. Keep it exact until an
// expression meets a label, array operation, state field or other output.
export class Decimal {
  readonly pair:Pair;
  constructor(op:string,left:number|Decimal,right?:number|Decimal){
    this.pair=operate(op,left instanceof Decimal?left.pair:fraction(left),
      right instanceof Decimal?right.pair:right===undefined?undefined:fraction(right));
  }
  number(){return approximate(this.pair);}
  exact(){return operate("==",this.pair,fraction(this.number()))[0]===1n;}
}
function approximate([n,d]:Pair){
  if (!d) return NaN;
  if (!n || d === 1n) return Number(n);
  const numerator = Number(n), denominator = Number(d);
  if (Number.isSafeInteger(numerator) && Number.isSafeInteger(denominator)) return numerator / denominator;
  // Large coefficients can both overflow Number even when their ratio is small.
  // Divide before formatting with guard digits beyond the smallest subnormal.
  const scale = places + 20;
  return fromUnits(n * 10n ** BigInt(scale) / d, scale);
}

export function sliderGrid(min: number, limit: number, step: number) {
  const start = units(min), stride = units(step), one = units(1);
  const count = (units(limit) - start) / stride;
  const max = fromUnits(start + count * stride);

  function at(index: bigint) {
    if (index <= 0n) return min;
    if (index >= count) return max;
    return fromUnits(start + index * stride);
  }

  return {
    max,
    aligned(value: number, exact=false) {
      const distance = units(value) - start;
      const remainder = distance % stride;
      if (exact) return remainder===0n;
      // Keep the original tolerance of 1e-7 steps for existing slider values.
      if (remainder * 10_000_000n < stride || (stride - remainder) * 10_000_000n < stride) return true;
      // At the precision limit, the displayed number can round to either side of a tick.
      const lower = distance / stride;
      return at(lower) === value || at(lower + 1n) === value;
    },
    ratio(value: number) {
      if (value <= min || !count) return 0;
      if (value >= max) return 1;
      return fromUnits((units(value) - start) * one / (count * stride));
    },
    snap(x: number) {
      return at((units(x) * count + one / 2n) / one);
    },
    adjust(value: number, direction: number) {
      return at((units(value) - start + stride / 2n) / stride + BigInt(direction));
    },
  };
}
