import { z } from "zod";

export const paneProseSchema=z.object({before:z.string(),after:z.string()});
export const paneFailureSchema=z.object({message:z.string(),surfaceId:z.string().optional(),revision:z.number().optional()});

// Skip inline code examples. Quoted attributes can contain ">", and the tag
// name can be on its own line before attributes in a streamed notification.
const notificationTag = /`+[^`]*`+|<(\/?)(agent-response|user_request)(?=[\s/>]|$)(?:[^<>"']|"[^"]*"|'[^']*')*(?:>|$)/gi;

function closesFence(line:string, fence:string) {
  const close=line.trim();
  return close.startsWith(fence) && /^(`+|~+)$/.test(close);
}

function lastNotificationClose(lines:string[], after:number) {
  for(let i=lines.length-1;i>after;i--){
    if(!lines[i].includes("</"))continue;
    for(const [,closing] of lines[i].matchAll(notificationTag))if(closing)return i;
  }
  return -1;
}

// Keep ordinary Markdown fences open too: OpenUI inside a code sample is literal.
export function openUiFences(lines:string[]) {
  const blocks:{kind:"inline"|"pane"|"answer";start:number;end?:number}[]=[];
  const notifications:string[]=[];
  let lastClose:number|undefined;
  const unclosed = new Map<string,number>();
  let fence="",start=-1;
  for(let i=0;i<lines.length;i++){
    const line=lines[i];
    if(!fence){
      const match=line.match(/^ {0,3}(`{3,}|~{3,})(\S*)/);
      if(notifications.length && match){
        // Only shield a complete example followed by a notification close.
        // Otherwise a truncation must unwind before the next real fence.
        lastClose ??= lastNotificationClose(lines,i);
        const marker=match[1];
        // A failed scan also rules out longer markers in the remaining suffix.
        if(marker.length < (unclosed.get(marker[0]) ?? Infinity)){
          let k=i+1;
          while(k<lastClose && !closesFence(lines[k],marker))k++;
          if(k<lastClose){i=k;continue;}
          unclosed.set(marker[0],marker.length);
        }
      }
      if(!match || notifications.length){
        if(!line.includes("<"))continue;
        for(const [tag,closing,name] of line.matchAll(notificationTag)){
          if(!name)continue;
          const kind=name.toLowerCase();
          if(closing){
            // An outer close also ends any truncated inner notifications.
            const at=notifications.lastIndexOf(kind);
            if(at>=0)notifications.length=at;
          }else if(!tag.endsWith("/>"))notifications.push(kind);
        }
        continue;
      }
      fence=match[1];
      start=i;
      if(fence==="```"&&match[2]==="answer")blocks.push({kind:"answer",start});
      else if(line==="```openui-pane")blocks.push({kind:"pane",start});
      else if(fence==="```"&&match[2]==="openui-lang")blocks.push({kind:"inline",start});
    }else{
      if(!closesFence(line,fence))continue;
      const block=blocks.at(-1);
      if(block?.start===start)block.end=i;
      fence="";
    }
  }
  return blocks;
}

// Execution still requires exactly one closed pane command.
export function paneFence(text:string,_protocol?:"openui"|"a2ui") {
  const lines=text.split(/\r?\n/);
  const panes=openUiFences(lines).filter(block=>block.kind==="pane");
  const count=panes.length;
  if(count!==1||panes[0].end===undefined)return {count,block:undefined};
  const {start,end}=panes[0];
  return {count,block:{source:lines.slice(start+1,end).join("\n"),before:lines.slice(0,start).join("\n").trim(),after:lines.slice(end+1).join("\n").trim()}};
}
