export const textLimit = 12000;

export const markdownSyntax = "Text/cells: **bold** *italic* ~~strike~~ `code` <u>underline</u>.";

type Run = {text:string;bold?:boolean;italic?:boolean;underline?:boolean;strike?:boolean;code?:boolean};

// Keep unmatched delimiters literal. Code and escaped punctuation never open a span.
export function inlineRuns(text:string):Run[] {
  const runs:Run[]=[];
  const stack:{token:string;start:number}[]=[];
  const pattern=/\\[\\*`~<]|`[^`\n]+`|\*{1,3}|~~|<u>|<\/u?>/g;
  let offset=0;
  for(const match of text.matchAll(pattern)){
    const index=match.index;
    if(index>offset)runs.push({text:text.slice(offset,index)});
    let token=match[0];
    offset=index+token.length;
    if(token.startsWith("\\")){runs.push({text:token.slice(1)});continue;}
    if(token.startsWith("`")){runs.push({text:token.slice(1,-1),code:true});continue;}
    while(token){
      const top=stack.at(-1);
      const closing=token==="</u>"||token==="</>";
      const closes=closing ? top?.token==="<u>" : top && token!=="<u>" && token.startsWith(top.token) && !/\s/.test(text[index-1]);
      if(top && closes && runs.length>top.start+1){
        stack.pop();
        runs[top.start].text="";
        for(let i=top.start+1;i<runs.length;i++){
          const run=runs[i];
          if(top.token==="<u>")run.underline=true;
          else if(top.token==="~~")run.strike=true;
          else {
            if(top.token.length>=2)run.bold=true;
            if(top.token.length!==2)run.italic=true;
          }
        }
        token=closing?"":token.slice(top.token.length);
      }else{
        if(!closing && stack.length<12 && offset<text.length && !/\s/.test(text[offset]))
          stack.push({token,start:runs.length});
        runs.push({text:token});
        break;
      }
    }
  }
  if(offset<text.length)runs.push({text:text.slice(offset)});
  return runs.filter(run=>run.text);
}

export function plainText(text:string):string {
  return /[*`~<\\]/.test(text) ? inlineRuns(text).map(run=>run.text).join("") : text;
}

export function displayValue(value:unknown):string {
  if(value===null||value===undefined)return "—";
  if(typeof value!=="number"||!Number.isFinite(value))return String(value);
  const raw=String(value);
  if(raw.includes("e"))return raw;
  const [whole,fraction]=raw.split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g,",")+(fraction===undefined?"":"."+fraction);
}

export function uniqueLabels(labels:readonly string[]) {
  return new Set(labels.map(plainText)).size===labels.length;
}
