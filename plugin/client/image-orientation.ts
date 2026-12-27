import { readOrientation } from "../shared/exif.ts";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

// Chromium handles JPEG and PNG but ignores WebP orientation. Native
// decoders vary. For those paths neutralize the orientation byte on a local
// display copy and transform the pixels ourselves, including square images.
export function displayImage(uri: string, web: boolean) {
  const original = {uri,orientation:1};
  const webp = uri.startsWith("data:image/webp;");
  const png = uri.startsWith("data:image/png;");
  if ((!webp && web) || uri.startsWith("data:image/gif;")) return original;
  const start = uri.indexOf(",")+1;
  const length = (uri.length-start)*3/4 - (uri.endsWith("==")?2:uri.endsWith("=")?1:0);
  // Random byte access skips compressed data without materializing a second
  // multi-megabyte buffer. Each byte overlaps exactly two base64 sextets.
  const sextet = (i:number) => alphabet.indexOf(uri[i]);
  function byte(p:number) {
    if (p<0 || p>=length) throw Error("Invalid image metadata");
    const i = start + Math.floor(p*4/3);
    return ((sextet(i)*64 + sextet(i+1)) >>> (4-2*(p%3))) & 255;
  }
  function patch(p:number, value:number) {
    const i = start + Math.floor(p*4/3), shift = 4-2*(p%3);
    const bits = ((sextet(i)*64 + sextet(i+1)) & ~(255<<shift)) | (value<<shift);
    uri = uri.slice(0,i)+alphabet[bits>>6]+alphabet[bits&63]+uri.slice(i+2);
  }
  const word = (p:number) => byte(p)*256+byte(p+1);
  const matches = (p:number,s:string) => [...s].every((c,i)=>byte(p+i)===c.charCodeAt(0));
  function normalize(t:number,end:number) {
    const {orientation,offset} = readOrientation(end-t,i=>byte(t+i));
    if (orientation===1) return original;
    patch(t+offset,1);
    if (png) {
      let crc = -1;
      for(let i=t-4;i<end;i++){
        crc ^= byte(i);
        for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
      }
      for(let j=0;j<4;j++)patch(end+j,(~crc>>>(24-8*j))&255);
    }
    return {uri,orientation};
  }
  // The server validated chunk structure and bounds. Stop as soon as
  // metadata can no longer occur in the format being displayed.
  if (webp) {
    if (!matches(12,"VP8X") || !(byte(20)&8)) return original;
    for(let p=30;p<length;){
      const n=byte(p+4)+256*byte(p+5)+65536*byte(p+6)+16777216*byte(p+7);
      if(matches(p,"EXIF"))return normalize(p+8+(matches(p+8,"Exif\0\0")?6:0),p+8+n);
      p+=8+n+n%2;
    }
  } else if (png) {
    for(let p=33;p<length;){
      const n=65536*word(p)+word(p+2);
      if(matches(p+4,"IDAT"))break;
      if(matches(p+4,"eXIf"))return normalize(p+8,p+8+n);
      p+=12+n;
    }
  } else {
    for(let p=2;p<length;){
      while(byte(p)===255)p++;
      const marker=byte(p++);
      if(marker===0xda)break;
      if(marker===1 || (marker>=0xd0 && marker<=0xd7))continue;
      const n=word(p);
      if(n<2)throw Error("Invalid image metadata");
      if(marker===0xe1 && n>=8 && matches(p+2,"Exif\0\0"))return normalize(p+8,p+n);
      p+=n;
    }
  }
  return original;
}

export function pixelTransform(orientation:number,width:number,height:number) {
  if(orientation===1)return;
  const swap=orientation>=5;
  const rotate=swap?"90deg":"0deg";
  const scaleX=[2,3,7,8].includes(orientation)?-1:1;
  const scaleY=[3,4,5,8].includes(orientation)?-1:1;
  return {width:swap?height:width,height:swap?width:height,
    transform:[{rotate},{scaleX},{scaleY}]};
}
