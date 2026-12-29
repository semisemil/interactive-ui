// Suppress long arithmetic tails only near a much shorter decimal.
// Never round a nonzero small measurement to zero or scale the tolerance with magnitude.
export function calculatedText(value:number):string {
  const raw=String(value);
  if(!Number.isInteger(value) && Number.isFinite(value)){
    const short=Number(value.toFixed(6));
    if(short!==0 && Math.abs(short-value)<=1.01e-10 && raw.length-String(short).length>=8)
      return String(short);
    const precise=Number(value.toPrecision(12));
    if(Math.abs(precise-value)<=Number.EPSILON*Math.abs(value))return String(precise);
  }
  return raw;
}

// A control may only shorten values if adjacent ticks remain distinct.
export function sliderText(value:number,step:number):string {
  const text=calculatedText(value);
  return Math.abs(Number(text)-value)<step/2 ? text : String(value);
}

export function sourceValue(value:unknown):string {
  return format(value,String);
}

export function displayValue(value:unknown):string {
  return format(value,calculatedText);
}

function format(value:unknown,decimal:(value:number)=>string):string {
  if(value===null||value===undefined)return "—";
  if(typeof value!=="number"||!Number.isFinite(value))return String(value);
  const raw=decimal(value);
  if(raw.length<=3 || raw.includes("e"))return raw;
  const dot=raw.indexOf(".");
  const end=dot<0?raw.length:dot;
  if(end<=(raw[0]==="-"?4:3))return raw;
  return raw.slice(0,end).replace(/\B(?=(\d{3})+(?!\d))/g,",")+raw.slice(end);
}
