import { open, realpath, stat } from "node:fs/promises";
import { extname, isAbsolute, join, relative, sep } from "node:path";
import { annotatedRpc, type AnnotatedImage } from "../shared/annotated.ts";

const maxBytes = 8 * 1024 * 1024;

export async function readAnnotatedImage(cwd:string, path:string):Promise<AnnotatedImage> {
  annotatedRpc.input.shape.path.parse(path);
  if (!isAbsolute(cwd) || /^[\\/]{2}/.test(cwd)) throw Error("A local workspace is required.");
  const root = await realpath(cwd);
  if (/^[\\/]{2}/.test(root)) throw Error("A local workspace is required.");
  const target = join(root, ...path.replace(/^\.([\\/])/, "").split(/[\\/]/));
  const file = await realpath(target);
  const resolved = relative(root, file);
  if (isAbsolute(resolved) || resolved === ".." || resolved.startsWith(".." + sep)) throw Error("The image resolves outside the workspace.");
  annotatedRpc.input.shape.path.parse(resolved);
  const info = await stat(file);
  if (!info.isFile()) throw Error("The image must be a regular file.");
  if (info.size > maxBytes) throw Error("Image exceeds 8 MiB.");
  const handle = await open(file, "r");
  try {
    const opened = await handle.stat();
    if (!opened.isFile() || opened.dev !== info.dev || opened.ino !== info.ino || await realpath(target) !== file) throw Error("The image changed while opening. Refresh to try again.");
    const bytes = Buffer.alloc(info.size + 1);
    let size = 0;
    while (size < bytes.length) {
      const { bytesRead } = await handle.read(bytes, size, bytes.length - size, size);
      if (!bytesRead) break;
      size += bytesRead;
    }
    if (size !== info.size || (await handle.stat()).mtimeMs !== info.mtimeMs || await realpath(target) !== file) throw Error("The image changed during the read. Refresh to try again.");
    const data = bytes.subarray(0,size), extension = extname(path).toLowerCase();
    let width = 0, height = 0, mime = "";
    if (extension === ".png" && data.length >= 33 && data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) && data.readUInt32BE(8) === 13 && data.toString("ascii",12,16) === "IHDR") {
      width = data.readUInt32BE(16); height = data.readUInt32BE(20); mime = "image/png";
    } else if (extension === ".gif" && data.length >= 13 && /^GIF8[79]a$/.test(data.toString("ascii",0,6))) {
      width = data.readUInt16LE(6); height = data.readUInt16LE(8); mime = "image/gif";
    } else if (/^\.jpe?g$/.test(extension) && data.length >= 4 && data[0] === 255 && data[1] === 216) {
      let offset = 2, orientation = 1;
      while (offset + 3 < data.length) {
        if (data[offset++] !== 255) break;
        while (data[offset] === 255) offset++;
        const marker = data[offset++];
        if (marker === 217 || marker === 218) break;
        if (marker === 1 || marker >= 208 && marker <= 215) continue;
        if (offset + 2 > data.length) break;
        const length = data.readUInt16BE(offset);
        if (length < 2 || offset + length > data.length) break;
        if (marker === 225 && length >= 16 && data.toString("ascii",offset+2,offset+8) === "Exif\0\0") {
          const start=offset+8, end=offset+length;
          const order=data.toString("ascii",start,start+2);
          if(order==="II"||order==="MM") {
            const word=(at:number)=>order==="II"?data.readUInt16LE(at):data.readUInt16BE(at);
            const long=(at:number)=>order==="II"?data.readUInt32LE(at):data.readUInt32BE(at);
            const directory=start+long(start+4);
            if(word(start+2)===42&&directory>=start+8&&directory+2<=end) {
              const entries=word(directory);
              for(let i=0;i<entries&&directory+2+(i+1)*12<=end;i++) {
                const entry=directory+2+i*12;
                if(word(entry)===274&&word(entry+2)===3&&long(entry+4)===1) orientation=word(entry+8);
              }
            }
          }
        }
        if ([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker) && length >= 8) {
          height = data.readUInt16BE(offset + 3); width = data.readUInt16BE(offset + 5); mime = "image/jpeg"; break;
        }
        offset += length;
      }
      // Image renderers apply EXIF orientation before placing normalized markers.
      if(orientation>=5&&orientation<=8)[width,height]=[height,width];
    }
    if (!mime || !width || !height || width > 20000 || height > 20000 || width * height > 20_000_000) throw Error("Use a valid PNG, JPEG or GIF image of at most 20 megapixels and 20,000 pixels per side.");
    return {uri:"data:" + mime + ";base64," + data.toString("base64"),width,height};
  } finally { await handle.close(); }
}
