import test, {type TestContext} from "node:test";
import assert from "node:assert/strict";
import fs, {mkdtemp, mkdir, writeFile, symlink, rm} from "node:fs/promises";
import {syncBuiltinESMExports} from "node:module";
import {tmpdir} from "node:os";
import {join,sep} from "node:path";
import {testClient} from "./test-client.ts";
import {act,createElement} from "react";
import {crc32} from "node:zlib";
import {readImage} from "../server/image.ts";
import {canonicalChild} from "../server/workspace-file.ts";
import {readDataset} from "../server/data.ts";
import {registerClientRpc} from "../server/rpc.ts";
import {imageLimit,imagePath,imageRpc,imagePreferences} from "../shared/image.ts";
import {projectInline} from "../server/inline.ts";
import {hydrateAnswer} from "../shared/answer.ts";
import {answerNodes} from "../shared/answer-tree.ts";
import {projectDrawing} from "../shared/geometry.ts";
import {definitionPlan} from "../shared/answer-plan.ts";
import {gallery} from "../shared/gallery.ts";
import {historicalReader} from "../shared/legacy.ts";
import {streamingPreview} from "../client/stream-preview.ts";
import {ImageRequests,type ImageState,type ImageKey} from "../client/image-requests.ts";
import {displayImage} from "../client/image-orientation.ts";
import {circleHitBox,hitAxis,imageSize,moveCircle,velocity} from "../client/image-layout.ts";

const cat=(...parts:Buffer[])=>Buffer.concat(parts);
const hex=(s:string)=>Buffer.from(s,"hex");
function tiff(value:number,le=true) {
  const b=le ? hex("49492a0008000000010012010300010000000000000000000000")
    : hex("4d4d002a00000008000101120003000000010000000000000000");
  b[le?18:19]=value;
  return b;
}
function chunk(type:string,b:Buffer) {
  const out=Buffer.alloc(12+b.length);
  out.writeUInt32BE(b.length);out.write(type,4);b.copy(out,8);
  out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4);
  return out;
}
const pngHeader=(w=400,h=200)=>{
  const b=Buffer.alloc(13);
  b.writeUInt32BE(w);b.writeUInt32BE(h,4);
  return cat(hex("89504e470d0a1a0a"),chunk("IHDR",b));
};
const idat=chunk("IDAT",hex("01")), end=chunk("IEND",Buffer.alloc(0));
const png=(...metadata:Buffer[])=>cat(pngHeader(),...metadata,idat,end);
const prefix=Buffer.from("Exif\0\0");
function jpeg(t:Buffer,after=false){
  const app=cat(hex("ffe10022"),prefix,t);
  const sof=hex(after?"ffc2000b0800c8019001011100":"ffc0000b0800c8019001011100");
  return cat(hex("ffd8ffff01ffd0"),after?sof:app,after?app:sof,hex(after?"ffda000801010000000001ff00ffd9":"ffda0008010100003f0001ff00ffd9"));
}
function riffChunk(type:string,b:Buffer){
  const out=Buffer.alloc(8+b.length+b.length%2);
  out.write(type);out.writeUInt32LE(b.length,4);b.copy(out,8);
  return out;
}
function riff(...chunks:Buffer[]) {
  const out=cat(Buffer.from("RIFF    WEBP"),...chunks);
  out.writeUInt32LE(out.length-8,4);
  return out;
}
const vp8=riffChunk("VP8 ",hex("0000009d012a9001c800"));
const vp8l=riffChunk("VP8L",hex("2f8fc13110"));
const vp8x=(flags:number)=>riffChunk("VP8X",cat(Buffer.from([flags]),hex("0000008f0100c70000")));
const rawAlpha=riffChunk("ALPH",Buffer.alloc(1+400*200));
const anim=riffChunk("ANIM",Buffer.alloc(6));
const frame=(payload=vp8,x=0)=>riffChunk("ANMF",cat(Buffer.from([x]),hex("00000000008f0100c7000000000000"),payload));
const gif=Buffer.from("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==","base64");

async function workspace(t:TestContext){
  const dir=await mkdtemp(join(tmpdir(),"iui-images-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  async function read(data:Buffer,format="png"){
    const path="test."+format;
    await writeFile(join(dir,path),data);
    return readImage(dir,path);
  }
  return {dir,read};
}

test("workspace-only paths, strict input and canonical base64 limits",()=>{
  for(const path of ["","."," ","././a.png","/x.png","\\a.png","d:a.png","a//b.gif","a\\.\\a.jpg",
    ".a/a.png","a/../a.png","a\\../a.png","a.\\x.png","a /x.png","x\u007f.png","x\n.png","a.png:ads",
    "https://x.png","data:image/png;base64,x.png","x.svg","x.pdf","x.txt","nul.jpg","Con/x.png",
    "AUX.png","prn.foo.png","Com¹.JPG","LPT².gif","COM³/a.webp","LPT9.JPG","com1.png"])
    assert.equal(imagePath.safeParse(path).success,false,path);
  for(const path of ["./x.PnG",".\\하나 둘\\x.WeBP","COM10.jpg","ok/a.b.JPEG"])imagePath.parse(path);
  assert.equal(imageRpc.input.safeParse({agentId:"a",path:"x.png",cwd:"/"}).success,false);
  const data={uri:"data:image/png;base64,AA==",width:5000,height:4000};
  imageRpc.output.parse(data);
  for(const uri of ["","data:image/jpg;base64,AA==","data:image/png;base64,AB==","data:image/gif;base64,A=AA",
    "data:image/png;base64,AAAA=","data:image/png;base64,","data:image/png;base64,+/!a"])
    assert(!imageRpc.output.safeParse({...data,uri}).success);
  for(const type of ["jpeg","webp"]){
    const uri="data:image/"+type+";base64,"+Buffer.alloc(imageLimit).toString("base64");
    assert.equal(uri.length,11_184_835);
    imageRpc.output.parse({...data,uri});
    assert(!imageRpc.output.safeParse({...data,uri:uri+"A"}).success);
    assert(!imageRpc.output.safeParse({...data,uri:uri.slice(0,-1)+"A"}).success);
  }
  for(const change of [{width:5001},{height:0},{extra:true},{height:1.2},{height:20001,width:1}])
    assert(!imageRpc.output.safeParse({...data,...change}).success);
});

test("Windows canonical paths normalize separators without folding case",{skip:sep!=="\\"},()=>{
  for(const root of ["D:/a","D:\\a"]) {
    assert(canonicalChild(root,"D:/a/b.png"));
    assert(canonicalChild(root,"D:\\a/b.png"));
    assert(!canonicalChild(root,"D:/A/b.png"));
    assert(!canonicalChild(root,"d:/a/b.png"));
  }
});

test("image and dataset use exact canonical components and validate links twice",async t=>{
  const {dir}=await workspace(t);
  const root=join(dir,"Project"), inside=join(root,"inside"), hidden=join(root,".private");
  const sibling=join(dir,"project");
  for(const outside of [sibling,join(dir,"Project-old"),join(dir,"Projéct")])
    assert(!canonicalChild(root,join(outside,"a.png")));
  assert(!canonicalChild(root,root));
  assert(!canonicalChild(root,join(root,"COM²","a.png")));
  assert(canonicalChild(root,join(inside,"a.png")));
  const outside=join(dir,"Other");
  const dirs=[inside,hidden,outside];
  await mkdir(root);
  try{await mkdir(sibling);dirs.push(sibling);}
  catch(e){if((e as NodeJS.ErrnoException).code!=="EEXIST")throw e;t.diagnostic("Case-insensitive volume: exact component check only for Project/project");}
  for(const target of dirs){
    await mkdir(target,{recursive:true});
    for(const [file,bytes] of [["x.png",png()],["rows.csv","x\n1"],["rows.json",'[{"x":1}]']] as const)
      await writeFile(join(target,file),bytes);
    const name="link"+dirs.indexOf(target);
    await symlink(target,join(root,name),"junction");
    for(const path of ["x.png","rows.csv","rows.json"]){
      const result=(path==="x.png"?readImage:readDataset)(root,name+"/"+path);
      if(target===inside)await result;
      else await assert.rejects(result,/inaccessible/);
    }
  }
  for(const cwd of ["relative","\\\\host\\share","\\\\?\\D:\\root"])await assert.rejects(readImage(cwd,"x.png"));
  await mkdir(join(root,"dir.png"));
  await assert.rejects(readImage(root,"dir.png"));
  await writeFile(join(root,"rows.csv"),Buffer.alloc(1048577,65));
  await assert.rejects(readDataset(root,"rows.csv",1),/exceeds/);
  await readDataset(root,"rows.csv",2);
  await writeFile(join(root,"rows.csv"),Buffer.from([255]));
  await assert.rejects(readDataset(root,"rows.csv"),/UTF-8/);
  await writeFile(join(root,"rows.csv"),"x\n"+"1\n".repeat(100001));
  await assert.rejects(readDataset(root,"rows.csv"),/100,000/);
});

test("file replacement before or after open and growth during read discard bytes and close handles",async t=>{
  const {dir}=await workspace(t);
  const path=join(dir,"x.png");
  const original=fs.open;
  for(const timing of ["before","after","during"]){
    await writeFile(path,png());
    let closed=false;
    const swap=async()=>{await fs.rename(path,path+timing);await writeFile(path,png());};
    const mock=t.mock.method(fs,"open",async(name:string,mode:string)=>{
      if(timing==="before")await swap();
      const handle=await original(name,mode);
      if(timing==="after")await swap();
      return {
        stat:()=>handle.stat(),close:async()=>{await handle.close();closed=true;},
        async read(buffer:Buffer,offset:number,length:number,pos:number){
          assert.equal(buffer.length,png().length+1);
          if(timing==="during" && !offset)await fs.appendFile(path,"extra");
          return handle.read(buffer,offset,Math.min(length,8),pos);
        },
      };
    });
    syncBuiltinESMExports();
    try{await assert.rejects(readImage(dir,"x.png"),/changed/);assert(closed);}
    finally{mock.mock.restore();syncBuiltinESMExports();}
  }
});

test("PNG, JPEG before and after SOF, still and animated WebP: both byte orders, orientations 1-8",async t=>{
  const {read}=await workspace(t);
  for(const le of [false,true])for(let n=1;n<=8;n++){
    const tag=tiff(n,le);
    for(const [format,file] of [
      ["png",png(chunk("eXIf",tag))],["jpeg",jpeg(tag)],["jpg",jpeg(tag,true)],
      ["webp",riff(vp8x(8),vp8l,riffChunk("EXIF",tag))],
      ["webp",riff(vp8x(10),anim,frame(),riffChunk("EXIF",cat(prefix,tag)))],
    ] as const){
      const {width,height,uri}=await read(file,format);
      assert.deepEqual([width,height],n>=5?[200,400]:[400,200]);
      const display=displayImage(uri,false);
      assert.equal(display.orientation,n);
      assert.equal(displayImage(display.uri,false).orientation,1);
      if(format==="png"){
        const b=Buffer.from(display.uri.split(",")[1],"base64");
        assert.equal(crc32(b.subarray(37,67)),b.readUInt32BE(67));
      }
      assert.equal(uri,"data:image/"+(format==="jpg"?"jpeg":format)+";base64,"+file.toString("base64"));
    }
  }
});

test("PNG orientation changes preserve adjacent bytes across base64 boundaries",()=>{
  for(const padding of [0,1,2,65536]){
    const tail=Buffer.alloc(padding,0x7b);
    const file=(orientation:number)=>png(chunk("eXIf",cat(tiff(orientation,false),tail)));
    const uri="data:image/png;base64,"+file(6).toString("base64");
    const display=displayImage(uri,false);
    assert.equal(display.orientation,6);
    assert.deepEqual(Buffer.from(display.uri.split(",")[1],"base64"),file(1));
  }
});

test("PNG chunks, CRC, bounded TIFF, duplicate tags and exact byte and pixel ceilings",async t=>{
  const {read}=await workspace(t);
  const meta=chunk("eXIf",tiff(6)), bad=Buffer.from(meta);
  bad[bad.length-1]^=1;
  const dup=cat(tiff(1).subarray(0,22),tiff(2).subarray(10));
  dup[8]=2;
  const invalid=[tiff(0),tiff(9),dup,tiff(1).subarray(0,25),cat(prefix,tiff(1))];
  for(const [i,v] of [[0,0],[2,0],[4,4],[4,26],[12,1],[14,2]]){
    const b=tiff(6);b[i]=v;invalid.push(b);
  }
  const broken=png();broken[33]=255;
  for(const file of [Buffer.alloc(0),png(meta,meta),png(bad),cat(pngHeader(),idat,meta,end),
    cat(pngHeader(),end),cat(pngHeader(),idat,chunk("tEXt",hex("00")),idat,end),broken,png().subarray(0,-1),
    gif,...invalid.map(tag=>png(chunk("eXIf",tag)))])await assert.rejects(read(file));
  for(const [w,h,ok] of [[20000,1,true],[20001,1,false],[5000,4000,true],[5000,4001,false],[0,2,false]] as const){
    const result=read(cat(pngHeader(w,h),idat,end));
    if(ok)assert.equal((await result).width,w);else await assert.rejects(result);
  }
  const large=png(chunk("tEXt",Buffer.alloc(imageLimit-png().length-12)));
  assert.equal((await read(large)).uri.length,11184834);
  await assert.rejects(read(cat(large,hex("00"))),/exceeds/);
});

test("GIF screen and frame bounds, JPEG marker lengths, missing scans and EOI",async t=>{
  const {read}=await workspace(t);
  for(const version of ["GIF87a","GIF89a"]){
    const b=Buffer.from(gif);b.write(version);b[6]=10;
    assert.equal((await read(b,"gif")).width,10);
    b[20]=10;
    await assert.rejects(read(b,"gif"));
  }
  for(const b of [gif.subarray(0,-1),gif.subarray(0,17),cat(gif.subarray(0,19),hex("3b"))])
    await assert.rejects(read(b,"gif"));
  const jpg=jpeg(tiff(1));
  for(const b of [hex("ffd8ffe10000"),jpg.subarray(0,-2),jpeg(tiff(0)),cat(jpg.subarray(0,-15),hex("ffd9"))])
    await assert.rejects(read(b,"jpg"));
});

test("sequential and progressive JPEG scans validate component IDs, tables and spectral bounds",async t=>{
  const {read}=await workspace(t);
  for (const marker of ["c0","c2"]) {
    const scan=(selectors="01000211",bounds=marker==="c2"?"000000":"003f00",second="02")=>hex(
      "ffd8ff"+marker+"000e0800c8019002011100"+second+"1100ffda000a02"+selectors+bounds+"01ffd9");
    assert.equal((await read(scan(),"jpg")).width,400);
    for (const invalid of [scan("03000211"),scan("01000111"),scan("01ff0211"),scan("01000204"),
      scan(undefined,undefined,"01"),...["403f00","004000","100200","003fe0","003f0e"].map(bounds=>scan(undefined,bounds))])
      await assert.rejects(read(invalid,"jpg"),/Invalid/);
    if(marker==="c0")await assert.rejects(read(scan(undefined,"010000"),"jpg"),/Invalid/);
  }
});

// Single-component SOF and SOS with independently variable process parameters.
function jpegScan(sof:number,precision:number,tables:number,ss:number,se:number,ahAl:number) {
  return Buffer.from([0xff,0xd8,0xff,sof,0,11,precision,0,1,0,1,1,1,0x11,0,
    0xff,0xda,0,8,1,1,tables,ss,se,ahAl,1,0xff,0xd9]);
}

test("baseline and extended sequential JPEG require a complete scan and process-specific precision and tables",async t=>{
  const {read}=await workspace(t);
  for(const sof of [0xc0,0xc1,0xc5,0xc9,0xcd]){
    const baseline=sof===0xc0;
    const scan=(tables=0x11,ss=0,se=63,ahAl=0,precision=8)=>read(jpegScan(sof,precision,tables,ss,se,ahAl),"jpg");
    await scan();
    if(!baseline)await scan(0x33,0,63,0,12);
    for(const tables of baseline?[0x20,0x02]:[0x40,0x04])await assert.rejects(scan(tables),/Invalid/);
    for(const [ss,se,ahAl] of [[1,63,0],[0,0,0],[0,62,0],[0,63,0x10],[0,63,1]])
      await assert.rejects(scan(0,ss,se,ahAl),/Invalid/);
    await assert.rejects(scan(0,0,63,0,baseline?12:10),/Invalid/);
  }
});

test("progressive JPEG distinguishes DC from single-component AC scans",async t=>{
  const {read}=await workspace(t);
  for(const sof of [0xc2,0xc6,0xca,0xce]){
    const scan=(ss:number,se:number,ahAl=0,precision=8)=>read(jpegScan(sof,precision,0,ss,se,ahAl),"jpg");
    await scan(0,0);
    await scan(1,63,0xdc,12);
    for(const [ss,se,ahAl] of [[5,0,0],[0,63,0],[3,2,0],[1,64,0],[0,0,0xe0],[1,63,0x0e]])
      await assert.rejects(scan(ss,se,ahAl),/Invalid/);
    await assert.rejects(scan(0,0,0,9),/Invalid/);
    await assert.rejects(read(hex("ffd8ff"+sof.toString(16)+"000e080001000102011100021100ffda000a0201000200013f0001ffd9"),"jpg"),/Invalid/);
  }
});

test("lossless JPEG uses predictor and point transform instead of DCT spectral limits",async t=>{
  const {read}=await workspace(t);
  for(const sof of [0xc3,0xc7,0xcb,0xcf]){
    const scan=(precision:number,ss:number,ahAl:number,tables=0x30,se=0)=>read(jpegScan(sof,precision,tables,ss,se,ahAl),"jpg");
    const differential=sof===0xc7 || sof===0xcf;
    const predictor=differential?0:1;
    for(const ss of differential?[0]:[1,2,3,4,5,6,7])await scan(8,ss,0);
    for(const ss of differential?[1,7,8]:[0,8])await assert.rejects(scan(8,ss,0),/Invalid/);
    await scan(2,predictor,1);
    await scan(16,predictor,14);
    await scan(16,predictor,15);
    for(const [p,ahAl,tables,se] of [[1,0],[17,0],[8,8],[8,0x10],[8,0,1],[8,0,0x40],[8,0,0,1]])
      await assert.rejects(scan(p,predictor,ahAl,tables,se),/Invalid/);
  }
});

test("WebP complete RIFF walk, padding, image count, keyframe, version, flag and canvas checks",async t=>{
  const {read}=await workspace(t);
  for(const v of [vp8,vp8l])assert.equal((await read(riff(v),"webp")).width,400);
  const odd=riffChunk("JUNK",hex("01"));
  const badPad=Buffer.from(odd);badPad[9]=1;
  const delta=Buffer.from(vp8);delta[8]=1;
  const version=Buffer.from(vp8l);version[12]=32;
  const mismatch=Buffer.from(vp8);mismatch[14]=1;
  const exif=riffChunk("EXIF",tiff(1));
  for(const b of [riff(odd),riff(vp8,odd).subarray(0,-1),riff(vp8,badPad),riff(vp8,odd.subarray(0,-1)),
    riff(delta),riff(version),riff(vp8x(0)),riff(vp8,vp8l),riff(vp8x(8),vp8),riff(vp8,exif),
    riff(vp8x(8),vp8,exif,exif),riff(vp8x(0),mismatch),riff(vp8x(2),anim),riff(vp8x(2),frame()),
    riff(vp8x(2),anim,frame(vp8,1)),riff(vp8x(2),anim,frame(mismatch)),riff(vp8x(2),anim,frame(cat(vp8,vp8)))])
    await assert.rejects(read(b,"webp"));
});

for(const animated of [false,true]){
  test((animated?"ANMF":"Still")+" WebP checks the ALPH header and payload against the image area",async t=>{
    const {read}=await workspace(t);
    const canvas=vp8x(animated?0x12:0x10);
    // The animated canvas is wider than the 400x200 frame containing ALPH.
    if(animated)canvas.writeUIntLE(499,12,3);
    function file(body:Buffer){
      const alpha=riffChunk("ALPH",body);
      return animated?riff(canvas,anim,frame(cat(alpha,vp8))):riff(canvas,alpha,vp8);
    }
    for(const body of [
      Buffer.alloc(0),hex("01"),hex("2100"),hex("3100"),hex("0200"),hex("0300"),
      Buffer.alloc(400*200),Buffer.alloc(2+400*200),
    ])await assert.rejects(read(file(body),"webp"),/Invalid/);

    const filtered=Buffer.alloc(1+400*200);
    filtered[0]=0x1c; // Level reduction and gradient filtering, no compression.
    // libwebp's lossless alpha stream for 400x200 pixels at opacity 128.
    const compressed=hex("010750c08808084892feff0f23fa9ff19fff4304");
    for(const body of [filtered,compressed,hex("0100")]){
      for(const reserved of [0,0x40,0x80,0xc0]){
        const payload=Buffer.from(body);
        payload[0]|=reserved;
        assert.equal((await read(file(payload),"webp")).width,animated?500:400);
      }
    }
  });
}

test("extended WebP requires one flagged ICCP before reconstruction and ALPH immediately before lossy pixels",async t=>{
  const {read}=await workspace(t);
  const icc=riffChunk("ICCP",hex("01")),alpha=rawAlpha;
  const other=riffChunk("JUNK",hex("00")),xmp=riffChunk("XMP ",hex("01"));
  for(const file of [
    riff(vp8x(0x30),icc,alpha,vp8),riff(vp8x(0x20),other,icc,vp8,xmp),
    riff(vp8x(0x10),vp8l),riff(vp8x(0x30),icc,vp8l,other),
  ])assert.equal((await read(file,"webp")).width,400);
  for(const parts of [
    [vp8x(0x10),vp8,alpha],[vp8x(0x10),alpha,alpha,vp8],[vp8x(0x10),alpha,vp8l],
    [vp8x(0x10),alpha,other,vp8],[vp8x(0x10),vp8],[vp8x(0),alpha,vp8],[alpha,vp8],
    [vp8x(0x20),vp8,icc],[vp8x(0x20),vp8l,icc],[vp8x(0x20),icc,icc,vp8],
    [vp8x(0x30),alpha,icc,vp8],[vp8x(0x20),vp8],[vp8x(0),icc,vp8],[icc,vp8],
  ])await assert.rejects(read(riff(...parts),"webp"),/Invalid/);
});

test("animated WebP scopes ALPH to each frame and rejects container chunks inside ANMF",async t=>{
  const {read}=await workspace(t);
  const icc=riffChunk("ICCP",hex("01")),alpha=rawAlpha;
  const transparent=frame(cat(alpha,vp8));
  const valid=riff(vp8x(0x32),icc,anim,transparent,frame(),transparent,frame(vp8l));
  assert.equal((await read(valid,"webp")).width,400);
  for(const parts of [
    [vp8x(2),anim,transparent],[vp8x(0x12),alpha,anim,frame()],[vp8x(0x12),anim,alpha,frame()],
    [vp8x(0x22),anim,icc,frame()],[vp8x(0x22),anim,frame(),icc],
  ])await assert.rejects(read(riff(...parts),"webp"),/Invalid/);
  for(const payload of [cat(vp8,alpha),cat(alpha,alpha,vp8),cat(alpha,vp8l),cat(alpha,riffChunk("JUNK",hex("01")),vp8),
    ...[icc,anim,vp8x(0),frame(),riffChunk("EXIF",tiff(1)),riffChunk("XMP ",hex("01"))].map(c=>cat(c,vp8))])
    await assert.rejects(read(riff(vp8x(0x12),anim,frame(payload)),"webp"),/Invalid/);
});

test("image.read uses only the active agent workspace and separate explicit settings", async t=>{
  const {dir}=await workspace(t);
  await writeFile(join(dir,"x.png"),png());
  const handlers=new Map<string,Function>(),settings:unknown[]=[];
  registerClientRpc({
    registerSettings(s:unknown){settings.push(s);},
    handle(r:{name:string},fn:Function){handlers.set(r.name,fn);},
  } as never,{} as never,{} as never);
  assert(settings.includes(imagePreferences));
  assert.equal(imagePreferences.schema.parse({}).imageLoadMode,"explicit");
  const load=handlers.get("image.read")!;
  const broken={ref:()=>({refresh:async()=>{throw Error("Cannot open "+dir);}})};
  await assert.rejects(load({agentId:"a",path:"x.png"},{paseo:{agents:broken}}),
    {message:"Could not access agent workspace."});
  for(const archivedAt of [undefined,"yesterday",null]){
    const agents={ref(id:string){
      assert.equal(id,"a");
      return {refresh:async()=>archivedAt===undefined?null:{agent:{cwd:dir,archivedAt}}};
    }};
    const result=load({agentId:"a",path:"x.png"},{paseo:{agents}});
    if(archivedAt===null)assert.equal((await result).width,400);
    else await assert.rejects(result,/missing or archived/);
  }
});

test("JSX images and rectangles compile in chat and restored script plans, never as legacy leaves",()=>{
  const items=gallery.filter(g=>["workspace-image","image-point","image-region"].includes(g.id));
  assert.equal(items.length,3);
  for(const {source} of items){
    const projection=projectInline({source});
    assert(!projection.components.some(c=>c.type==="Rect"));
    const plan=hydrateAnswer(JSON.parse(JSON.stringify(projection.plan)));
    const root=plan.render(plan.initial,0);
    if(root.tag==="drawing"){
      const rect=root.children[0];
      assert(typeof rect!=="string");
      assert.deepEqual(rect.props.onClick(),{selected:true});
      plan.render({...plan.initial,selected:true},1);
    }
    assert(!JSON.stringify(projection).includes("data:image/"));
  }
  const shape='<rect x={0} y={1} width={2} height={3}/>';
  projectInline({source:"<drawing>"+shape+"</drawing>"});
  for(const source of ["<Drawing src={undefined}/>","<drawing><Rect width={-1} onDrag={()=>({})}>bad</Rect></drawing>",shape,"<text>"+shape+"</text>","<drawing src={undefined}/>",'<image path="a.png"/>','<image path="a.png" alt=" "/>',
    '<image path="a.png" alt="a" title="a"/>','<image path="a.png" alt="a">text</image>',
    '<image path="a.png" alt="a" onChange={()=>({})}/>','<drawing src=""/>','<drawing src="a.png" width={1}/>',
    '<drawing src="a.png" width={1} height={20001}/>','<drawing src="a.png" onClick="x"/>',
    '<drawing src="a.png" parts={[]}/>','<drawing src="a.png" layers={[]}/>','<drawing src="a.png">text</drawing>',
    '<drawing src="a.png"><image path="x.png" alt="test"/></drawing>',
    ...['width={-1}','width={1000001}','width={1} onDrag={()=>({})}','width={1} onDrop={()=>({})}',
      'width={1} onClick={1}','width={1} label=""'].map(a=>'<drawing><rect x={1} y={1} height={1} '+a+'/></drawing>')])
    assert.throws(()=>projectInline({source}),source);
  for(const value of [{tag:"image",props:{path:"x.png",alt:"x"},children:[]},
    {tag:"drawing",props:{src:"x.png"},children:[]},
    {tag:"drawing",props:{},children:[{tag:"rect",props:{x:0,y:0,width:1,height:1},children:[]}]}])
    assert.throws(()=>hydrateAnswer({version:1,views:[],bindings:[],initial:{},root:{type:"Literal",value}}).render({},0));
  const old={id:"a",typeName:"AnnotatedVisual",props:{title:"Old",path:"x.png",points:[]}};
  const restored=historicalReader(old,{},()=>{})(old);
  assert.equal(restored.typeName,"Unsupported");
  assert(!("path" in restored.props));
});

for(const component of ["Play","Scene"]){
  test("legacy "+component+" cannot authorize image reads through a matching owner",()=>{
    const play=component==="Play";
    const model=play?{playback:{}}:{s:{x:2}};
    const parent=play?{playback:{"@path":"/playback"},initial:{n:0},next:[{n:1}]}:
      {values:{"@path":"/s"},ranges:{x:[0,10]},mode:"apply",
        rules:[{on:"action",target:"inc",label:"Increment",set:{x:["+","@x",1]}}]};
    const file={component:"Image",path:"test.png",alt:"Test"};
    const q=queue();
    for(const leaf of [file,{component:"Drawing",src:"test.png"},{component:"Drawing"},{component:"Text",text:"Forged"}]){
      const components=[
        {id:"root",component,title:"Counter",...parent,children:["count","owned"]},
        {id:"count",component:"Text",text:play?"@n":"@x"},
        {id:"owned",owner:"root",...leaf},
      ];
      const source=JSON.stringify([{version:"1.0",createSurface:{surfaceId:"inline",dataModel:model,components}}]);
      const plan=definitionPlan(JSON.parse(source)[0].createSurface.components,play?{$playback:{}}:{$s:{x:2}});
      assert.ok(plan.views);
      const restored=hydrateAnswer(JSON.parse(JSON.stringify(plan)));
      const reason="path" in leaf || "src" in leaf ? /require JSX/ : /Reserved answer binding/;
      // The wire projection omits owned nodes. Inspect the actual client tree in auto mode.
      assert.throws(()=>{
        const root=restored.render(restored.initial,0);
        for(const node of answerNodes(root).values()){
          if(node.tag==="image" || node.tag==="drawing" && "src" in node.props)
            q.change(node.props.path??node.props.src);
        }
      },reason);
      assert.deepEqual(q.calls,[]);
      assert.throws(()=>projectInline({source,protocol:"a2ui"}),reason);
    }
  });
}

test("image overlays reject invalid geometry, forbidden properties, events and children before rendering",()=>{
  const draw=(shape:string)=>projectInline({source:'<drawing src="test.png">'+shape+'</drawing>'});
  const circle='circle cx={1} cy={2} r={3}',line='line x1={0} y1={1} x2={2} y2={3}';
  const label='label x={0} y={0}',rect='rect x={1} y={2} width={3} height={4}';
  draw('<circle key={0} id="c" cx={-1000000} cy={1000000} r={0} fill="red" label="Point" onClick={()=>({})} onDrag={()=>({})} onDrop={()=>({})}/>'+
    '<'+line+' stroke="blue"/><'+label+' color="red">Caption</label>');
  for(const shape of [
    '<circle cx={1} cy={2} r={-1}/>','<circle cx={1} r={3}/>','<circle cy={2} r={3}/>',
    '<circle cx={1} cy={2}/>','<circle cx={1} cy={2} r={1000001}/>','<circle cx={1000001} cy={2} r={1}/>',
    '<label x={0}>Missing y</label>','<label y={0}>Missing x</label>','<'+label+'><text>Nested</text></label>',
    '<'+circle+' onDrop="bad"/>','<'+circle+' unknown="bad"/>','<'+line+' onClick={()=>({})}/>',
    '<'+label+' onDrag={()=>({})}/>','<'+circle+'>child</circle>','<'+line+'>child</line>','<'+rect+'>child</rect>',
    ...[circle,line,label,rect].map(tag=>'<'+tag+' onChange={()=>({})}/>'),
    ...["x1","y1","x2","y2"].map((axis,i)=>'<'+line.replace(axis+"={"+i+"}",axis+"={1/0}")+'/>'),
  ])assert.throws(()=>draw(shape),shape);
  projectInline({source:'<drawing><circle r={-1}/><label>Legacy</label><line x1={1}/></drawing>'});
});

test("streaming closes only safe prefixes, never guesses a partial path or shape",()=>{
  const tick=String.fromCharCode(96).repeat(3);
  const preview=(body:string)=>streamingPreview(tick+"answer\n"+body+"\n","streaming","openui");
  const image='<image path="x.png" alt="x"/>';
  assert.equal(preview(image),image);
  assert.equal(preview('<box>'+image+'\n<image path="y'),'<box>'+image+'</box>');
  assert.equal(preview('<image path="x.png" alt={'),undefined);
  assert.equal(preview('<drawing src="x.png">'),undefined);
  for(const empty of ["{false}","{null}","{[]}","{/* comment */}","<>{false}</>"])
    assert.equal(preview('<drawing src="a.png">\n'+empty+'\n<rect'),undefined);
  const drawing='<drawing src="x.png">\n<rect x={0} y={0} width={10} height={20}/>';
  assert.equal(preview(drawing+'\n<circle cx={'),drawing+'</drawing>');
  assert.equal(preview(image+'\n'+tick),undefined);
});

const data={width:400,height:200,uri:"data:image/png;base64,AA=="};
function queue(){
  const calls:string[]=[],results:ImageState[]=[],finish:((success?:boolean)=>void)[]=[];
  const requests=new ImageRequests(s=>results.push(s));
  const change=(path:string,{auto=true,...options}:Partial<ImageKey> & {auto?:boolean}={})=>{
    const key={agentId:"a",hostId:"h",path,preview:false,hidden:false,...options};
    requests.change(key,{mode:auto?"auto":"explicit",ready:true,saving:false},({path})=>new Promise((resolve,reject)=>{
      calls.push(path);
      finish.push((success=true)=>success?resolve(data):reject(Error("private")));
    }));
    return key;
  };
  return {requests,calls,results,change,async settle(ok=true){finish.shift()!(ok);await Promise.resolve();}};
}
test("single-flight skips intermediate keys, drops obsolete reads, errors and decoder callbacks",async()=>{
  for(const final of ["D","A"])for(const success of [true,false]){
    const q=queue();
    for(const path of ["A","B","C",final])q.change(path);
    assert.deepEqual(q.calls,["A"]);
    await q.settle(success);
    assert.deepEqual(q.calls,["A",final]);
    assert(q.results.every(s=>s.phase==="loading"&&!s.data));
    await q.settle();
    const old=q.results.at(-1)!;
    assert.equal(old.phase,"decoding");
    q.change("Z");
    q.requests.decoded(old.id,true,data);
    assert.equal(q.results.at(-1)?.phase,"loading");
    await q.settle(false);
    assert.equal(q.results.at(-1)?.phase,"error");
    assert.equal(q.calls.length,3);
  }
  for(const option of [{hidden:true},{streaming:true},{preview:true},{agentId:""},{agentId:"gallery-preview"},{auto:false},null]){
    const q=queue();q.change("A");q.change("D");
    if(option)q.change("D",option);else q.requests.dispose();
    await q.settle();
    assert.deepEqual(q.calls,["A"]);
  }
});
test("explicit approvals are path and host scoped, auto does not approve, errors require retry",async()=>{
  const q=queue(), explicit={auto:false};
  const a=q.change("A",explicit);
  assert.equal(q.calls.length,0);
  q.requests.approve(a);q.requests.approve(a);
  assert.deepEqual(q.calls,["A"]);
  await q.settle();
  q.requests.decoded(q.results.at(-1)!.id,false,data);
  assert.equal(q.results.at(-1)?.phase,"error");
  q.requests.approve(a);
  await q.settle();
  q.requests.decoded(q.results.at(-1)!.id,true,data);
  assert.equal(q.results.at(-1)?.phase,"ready");
  q.change("B",explicit);
  q.change("B");
  await q.settle();
  q.change("B",explicit);
  assert.equal(q.results.at(-1)?.phase,"gate");
  q.change("A",explicit);
  await q.settle();
  q.change("A",{...explicit,hostId:"other"});
  q.change("A",{...explicit,agentId:"other"});
  assert.deepEqual(q.calls,["A","A","B","A"]);
});
test("display budget and clipped targets preserve oriented pixels and outside padding",()=>{
  assert.equal(imageSize(0,844,2,true),undefined);
  const portrait=imageSize(350,844,390/844,true)!;
  assert.equal(portrait.width,331.5);
  assert.equal(portrait.height,717.4);
  assert.equal(imageSize(1000,1000,2,true)?.width,960);
  assert.equal(imageSize(1000,1000,2,false)?.width,760);
  assert.equal(imageSize(350,844,20000,true),undefined);
  for(const ratio of [100,.01])assert(imageSize(350,844,ratio,true));
  assert.equal(circleHitBox(-16.08,-16.08,20.1,804,402),undefined);
  const sx=804/100,sy=402/100;
  assert.equal(circleHitBox(-2*sx,-3*sy,5*sy,804,402),undefined);
  assert.equal(circleHitBox(-16.08,-12.06,20.10,804,402),undefined);
  assert(circleHitBox(-16.08,-12.06,20.100001,804,402));
  assert.deepEqual(circleHitBox(0,0,0,804,402),{x:0,y:0,width:44,height:44});
  assert.deepEqual(circleHitBox(402,201,0,804,402),{x:380,y:179,width:44,height:44});
  assert.deepEqual(circleHitBox(-16.08,-16.08,24.12,804,402),{x:0,y:0,width:44,height:44});
  assert.equal(hitAxis(-400,40,400),undefined);
  assert.deepEqual(hitAxis(-20,40,400),{offset:0,size:44});
  assert.deepEqual(hitAxis(0,1,10),{offset:-17,size:44});
});

test("anisotropic circle drag converts a half second displacement to logical velocity",()=>{
  const origin={x:25,y:75,scaleX:400/100,scaleY:200/100};
  assert.equal(origin.x*origin.scaleX,100);
  assert.equal(origin.y*origin.scaleY,150);
  assert.equal(3.5*Math.min(origin.scaleX,origin.scaleY),7);
  const next=moveCircle(origin,40,-10,100,100);
  assert.deepEqual(next,{x:35,y:70});
  assert.deepEqual(moveCircle(origin,900,-900,100,100),{x:100,y:0});
  assert.deepEqual(velocity({...origin,t:0,vx:0,vy:0},next,500),{...next,t:500,vx:20,vy:-10});
});

test("streaming, preview, hidden and absent authorization never start reads or reuse pixels",async()=>{
  for (const blocked of [{streaming:true},{preview:true},{hidden:true},{agentId:undefined},{agentId:"gallery-preview"}]){
    const q=queue();
    const key=q.change("A",blocked);
    const state=q.results.at(-1)!;
    assert.equal(state.phase,"blocked");
    assert.equal(state.reason,"hidden" in blocked?"hidden":"agentId" in blocked?"no-agent":"preview");
    q.requests.approve(key);
    assert.equal(q.calls.length,0);
    q.change("A");
    await q.settle();
    q.requests.decoded(q.results.at(-1)!.id,true,data);
    assert(q.results.at(-1)?.data);
    q.change("A",blocked);
    assert(!q.results.at(-1)?.data);
    assert.equal(q.calls.length,1);
  }
});

test("equivalent keys retain generation but gate, retry and queued drain use the latest transport",async()=>{
  for(const phase of ["gate","error","waiting"]){
    const q=queue(), calls:string[]=[];
    const settings={mode:phase==="gate"?"explicit" as const:"auto" as const,ready:true,saving:false};
    if(phase==="waiting")q.change("first");
    const key:ImageKey={agentId:"a",path:"last",preview:false,hidden:false};
    if(phase==="error"){
      q.requests.change(key,settings,async()=>{throw Error("offline");});
      await Promise.resolve();
      assert.equal(q.results.at(-1)?.phase,"error");
    }
    q.requests.change(key,settings,async()=>{calls.push("old");return data;});
    const before=q.results.length;
    q.requests.change({...key},settings,async()=>{calls.push("new");return data;});
    assert.equal(q.results.length,before);
    if(phase==="waiting")await q.settle();
    else q.requests.approve({...key});
    assert.deepEqual(calls,["new"]);
  }
});

test("auto requires a confirmed setting for this host and mounted card",()=>{
  const pending={mode:"auto" as const,ready:true,saving:true};
  const q=queue(), key=q.change("A",{auto:false});
  const calls:string[]=[];
  const load=async({path}:{path:string})=>{calls.push(path);return data;};
  q.requests.change(key,pending,load);
  new ImageRequests(()=>{}).change(key,pending,load);
  assert.deepEqual(calls,[]);
  q.requests.change(key,{...pending,saving:false},load);
  q.requests.change({...key,path:"B"},pending,load);
  assert.equal(q.results.at(-1)?.phase,"loading");
  q.requests.change({...key,hostId:"other"},pending,load);
  assert.equal(q.results.at(-1)?.phase,"gate");
  assert.deepEqual(calls,["A"]);
});

function imageClient(){
  const host={
    mode:"explicit",load:({path}:{path:string})=>Promise.resolve(data),
    defineTranslations:(messages:unknown)=>messages,useTranslation:()=>({locale:"en"}),
    useSettings:({id,schema}:typeof imagePreferences)=>({status:"ready",saving:false,
      values:id==="image"?{imageLoadMode:host.mode}:schema.parse({})}),
    useRpc:()=>host.load,
  };
  const {renderer,colors,native,load}=testClient(host);
  return {renderer,host,colors,native,AnswerRenderer:load("../client/answer-renderer").AnswerRenderer,
    Drawing:load("../client/drawing").Drawing,SceneContext:load("../client/scene").SceneContext,DataFrame:load("../client/data-frame").DataFrame};
}

function renderSource(source:string){
  const plan=hydrateAnswer(projectInline({source}).plan!);
  return plan.render(plan.initial,0);
}

test("React image and overlay lifecycle",async t=>{
  const {renderer,host,colors,native,AnswerRenderer,Drawing,SceneContext,DataFrame}=imageClient();
  const environment=globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const previous=environment.IS_REACT_ACT_ENVIRONMENT;
  environment.IS_REACT_ACT_ENVIRONMENT=true;
  t.after(()=>{environment.IS_REACT_ACT_ENVIRONMENT=previous;});
  for(const mode of ["explicit","auto"])await t.test(mode+" retains approval and single flight when details moves the copy slot",async t=>{
    const reads:string[]=[], finish:(()=>void)[]=[];
    host.mode=mode;
    host.load=({path})=>new Promise(resolve=>{reads.push(path);finish.push(()=>resolve(data));});
    const view=(letter:string)=>{
      const leaf=mode==="explicit"?'<image path="'+letter+'.png" alt="Photo"/>':'<drawing src="'+letter+'.png"/>';
      const root=renderSource('<box>'+leaf+'<details title="More"><button label={["Next?"]}/></details></box>');
      return createElement(AnswerRenderer,{surface:{agentId:"a",root},context:{colors,hostId:"h"},
        renderTrailingAction:()=>createElement("Copy")});
    };
    let tree:any;
    await act(async()=>{tree=renderer.create(view("A"));});
    t.after(async()=>{await act(async()=>tree.unmount());});
    const press=async(label:string)=>act(async()=>{tree.root.findByProps({accessibilityLabel:label}).props.onPress();});
    const beside=()=>tree.root.findByType("Copy").parent.parent.findAllByType("Image").length;
    if(mode==="explicit"){
      assert.deepEqual(reads,[]);
      await press("Load image");
    }
    const rail=()=>tree.root.findByType("Copy").parent.parent;
    const original=rail();
    await press("More");
    assert(rail()!==original);
    if(mode==="auto")for(const letter of ["B","C","D"])await act(async()=>tree.update(view(letter)));
    await press("More");
    assert(rail()===original);
    assert.deepEqual(reads,["A.png"]);
    await act(async()=>finish.shift()!());
    if(mode==="auto"){
      assert.deepEqual(reads,["A.png","D.png"]);
      await act(async()=>finish.shift()!());
    }
    const frame=tree.root.findAllByType("View").find((v:any)=>v.props.onLayout && v.props.style?.width==="100%");
    await act(async()=>frame.props.onLayout({nativeEvent:{layout:{width:320}}}));
    const wrapper=()=>tree.root.findByProps({testID:"iui-image"}).parent;
    assert.equal(wrapper().props.pointerEvents,"none");
    await act(async()=>tree.root.findByType("Image").props.onLoad());
    assert.equal(wrapper().props.pointerEvents,"box-none");
    assert.equal(beside(),1);
    await press("More");
    assert.equal(beside(),0);
    assert.equal(wrapper().props.pointerEvents,"box-none");
    assert.equal(reads.length,mode==="auto"?2:1);
  });
  await t.test("click-only circles tolerate jitter and synthetic clicks while movable circles retain relative drag",async t=>{
    const component=renderSource('<drawing src="a.png">'+
      '<circle label="Tap" cx={10} cy={10} r={3} onClick={()=>({})}/>'+
      '<circle label="Both" cx={50} cy={50} r={3} onClick={()=>({})} onDrag={(x,y)=>({})}/></drawing>');
    const calls:unknown[][]=[];
    const events={dispatch:(_:unknown,...args:unknown[])=>calls.push(args),previewAction:()=>{}};
    let tree:any;
    await act(async()=>{tree=renderer.create(createElement(Drawing,{component,colors,events,image:{width:400,height:200}}));});
    t.after(async()=>{await act(async()=>tree.unmount());});
    const target=(label:string)=>tree.root.findAllByType("View").find((v:any)=>v.props.accessibilityLabel===label).props;
    const tap=target("Tap"),both=target("Both");
    assert.equal(tap.accessibilityRole,"button");
    assert.equal(tap.style[1].cursor,"pointer");
    assert.equal(tap.style[1].touchAction,"pan-y");
    await act(async()=>tap.onFocus());
    assert.equal(target("Tap").style[0].borderWidth,2);
    await act(async()=>tap.onBlur());
    assert.equal(target("Tap").style[0].borderWidth,0);
    tap.onClick({detail:0});
    tap.onClick({detail:1});
    assert.deepEqual(calls.splice(0),[[]]);
    const pointer=(dx:number)=>({nativeEvent:{pageX:100+dx,pageY:25,locationX:10+dx,locationY:10,touches:[]}});
    const gesture=async(p:any,dx:number)=>act(async()=>{
      p.onResponderGrant(pointer(0));
      p.onResponderMove(pointer(dx));
      p.onResponderRelease(pointer(dx));
    });
    for(const dx of [3,5,7,8])await gesture(tap,dx);
    assert.deepEqual(calls.splice(0),[[],[],[]]);
    assert.equal(both.style[1].cursor,"grab");
    assert.equal(both.style[1].touchAction,"none");
    await gesture(both,1);
    await gesture(both,12);
    assert.deepEqual(calls,[[],[53,50]]);
  });
  for(const emptyLayers of [false,true])await t.test("plain drawing paints one background "+
    (emptyLayers?"with empty Scene layers":"before layout"),async t=>{
    const component=renderSource('<drawing><rect x={1} y={2} width={10} height={10} onClick={()=>({})}/></drawing>');
    if(emptyLayers)component.props.layers=[];
    let tree:any;
    await act(async()=>{tree=renderer.create(createElement(Drawing,{component,colors,events:{}}));});
    t.after(async()=>{await act(async()=>tree.unmount());});
    const views=()=>tree.root.findAllByType("View");
    const backgrounds=()=>views().filter((v:any)=>v.props.style?.backgroundColor===colors.surface0);
    const targets=()=>views().filter((v:any)=>v.props.accessibilityRole==="button");
    assert.equal(backgrounds().length,1);
    assert.equal(backgrounds()[0].props.style.borderRadius,8);
    assert.equal(tree.root.findAllByType("svg").length,0);
    assert.equal(targets().length,0);
    await act(async()=>tree.root.findByProps({testID:"iui-drawing"}).props.onLayout({nativeEvent:{layout:{width:400}}}));
    assert.equal(backgrounds().length,1);
    assert.equal(tree.root.findAllByType("rect").length,1);
    assert.equal(targets().length,1);
  });
  await t.test("native labels stay inside a resized drawing at unchanged coordinates",async t=>{
    native.Platform.OS="android";
    t.after(()=>{native.Platform.OS="web";});
    const view=(height:number)=>createElement(Drawing,{colors,component:renderSource(
      '<drawing width={100} height={'+height+'}><label x={50} y={95}>End</label></drawing>')});
    let tree:any;
    await act(async()=>{tree=renderer.create(view(100));});
    t.after(async()=>{await act(async()=>tree.unmount());});
    await act(async()=>tree.root.findByProps({testID:"iui-drawing"}).props.onLayout({nativeEvent:{layout:{width:100}}}));
    const bottom=()=>{
      const {top,lineHeight}=tree.root.findByProps({testID:"iui-shape-1"}).props.style.at(-1);
      return top+lineHeight;
    };
    assert.equal(bottom(),100);
    await act(async()=>tree.update(view(96)));
    assert.equal(bottom(),96);
  });
  for(const platform of ["web","android"])await t.test(platform+" paints resolved rectangle fills and strokes",async t=>{
    native.Platform.OS=platform;
    t.after(()=>{native.Platform.OS="web";});
    const palette={...colors,accentInk:"#123456"};
    const component=renderSource('<drawing src="a.png">'+
      ['fill="red" stroke="accent"','fill="ink" stroke="blue"','fill="#ff003380" stroke="transparent"',
        'stroke="purple"','fill="transparent"',''].map((props,i)=>
        '<rect x={'+10*i+'} y={20} width={8} height={10} '+props+'/>').join("")+'</drawing>');
    let tree:any;
    await act(async()=>{tree=renderer.create(createElement(Drawing,{component,colors:palette,image:{width:300,height:100}}));});
    t.after(async()=>{await act(async()=>tree.unmount());});
    const actual=platform==="web" ? tree.root.findAllByType("rect").map(({props}:any)=>[props.fill,props.stroke])
      : tree.root.findAllByType("View").filter((v:any)=>v.props.testID?.startsWith("iui-shape-"))
        .map(({props:{style}}:any)=>[style.backgroundColor,style.borderColor]);
    assert.deepEqual(actual,[["#eb5353",palette.accentInk],[colors.foreground,"#3985ed"],["#ff003380","transparent"],
      ["transparent","#9672e5"],["transparent",undefined],[colors.accent,undefined]]);
  });
  await t.test("bottom-right tangency never creates a button after a resize",async t=>{
    const component=renderSource('<drawing src="a.png">'+
      '<circle label="Tangent" cx={103} cy={104} r={5} onClick={()=>({})}/>'+
      '<circle label="Visible" cx={103} cy={104} r={5.000001} onClick={()=>({})}/>'+
      '<circle label="Handle" cx={100} cy={100} r={0} onDrag={()=>({})}/></drawing>');
    let tree:any;
    t.after(async()=>{await act(async()=>tree.unmount());});
    for(const width of [350,390,415,760]){
      const view=createElement(Drawing,{component,colors,image:{width,height:width},events:{}});
      await act(async()=>{if(tree)tree.update(view);else tree=renderer.create(view);});
      const targets=tree.root.findAllByType("View").filter((v:any)=>v.props.accessibilityRole);
      assert.deepEqual(targets.map((v:any)=>v.props.accessibilityLabel),["Visible","Handle"],String(width));
    }
  });
  for(const platform of ["web","android"])await t.test(platform+" projects a single rectangle for paint and input",async t=>{
    native.Platform.OS=platform;
    t.after(()=>{native.Platform.OS="web";});
    const component=renderSource('<drawing src="a.png">'+
      '<rect label="Pick" x={15} y={20} width={30} height={50} stroke="ink" onClick={()=>({})}/>'+
      '<rect label="Outside" x={100} y={10} width={10} height={10} onClick={()=>({})}/>'+
      '<rect x={10} y={10} width={10} height={10}/></drawing>');
    const rect=component.children[0];
    assert(typeof rect!=="string");
    let reads=0;
    Object.defineProperty(rect.props,"x",{get(){reads++;return 15;}});
    let tree:any;
    await act(async()=>{tree=renderer.create(createElement(Drawing,{component,colors,image:{width:300,height:100},events:{}}));});
    t.after(async()=>{await act(async()=>tree.unmount());});
    const views=tree.root.findAllByType("View");
    const targets=views.filter((v:any)=>v.props.accessibilityRole);
    assert.deepEqual(targets.map((v:any)=>v.props.accessibilityLabel),["Pick"]);
    const {left,top,width,height}=targets[0].props.style[0];
    const vector=platform==="web" ? tree.root.findAllByType("rect")[0].props :
      views.find((v:any)=>v.props.testID==="iui-shape-1").props.style;
    const b=vector.borderWidth??0;
    assert.deepEqual([left,top,width,height],[45,20,90,50]);
    assert.deepEqual([vector.x??vector.left+b/2,vector.y??vector.top+b/2,vector.width-b,vector.height-b],[left,top,width,height]);
    assert.equal(reads,1);
  });
  await t.test("Scene keeps logical vectors, live picks, keyboard handles and native text measurement",async t=>{
    const component={id:"canvas",tag:"drawing",children:[],props:projectDrawing({
      width:100,height:100,parts:[
        ["target","title","Label",["text",25,30,"A & B","ink"]],
        ["polygon",[[0,0],[10,10],[0,20]],"red"],
        ["handle",50,50,"x","Move"],
      ],
    })};
    const calls:unknown[]=[];
    const handle={track:"canvas",index:2,id:"x",axis:"x",motion:{value:{now:50},adjust:(n:number)=>({x:50+n})}};
    const view=(version:number)=>createElement(SceneContext.Provider,{value:{
      targets:[handle],disabled:false,focus:()=>{},update:(value:unknown)=>calls.push(value),
      events:{pick:(name:string)=>name ? ()=>calls.push([version,name]) : undefined,handle:()=>({})},
    }},createElement(Drawing,{component,colors}));
    let tree:any;
    await act(async()=>{tree=renderer.create(view(1));});
    t.after(async()=>{native.Platform.OS="web";await act(async()=>tree.unmount());});
    await act(async()=>tree.root.findByProps({testID:"iui-drawing"}).props.onLayout({nativeEvent:{layout:{width:300}}}));
    assert.equal(tree.root.findByType("svg").props.viewBox,"0 0 100 100");
    assert.equal(tree.root.findByType("text").props.x,25);
    assert.equal(tree.root.findByType("polygon").props.fill,"#eb5353");
    const pick=()=>tree.root.findByType("g").props.onClick({detail:0});
    pick();
    await act(async()=>tree.update(view(2)));
    pick();
    tree.root.findAllByType("View").find((v:any)=>v.props.testID==="iui-handle-3").props.onKeyDown({key:"ArrowRight",preventDefault(){}});
    assert.deepEqual(calls,[[1,"title"],[2,"title"],{x:51}]);
    native.Platform.OS="android";
    await act(async()=>tree.update(view(3)));
    const {content}=tree.root.findByType(DataFrame).props;
    assert.equal(content.measure,true);
    assert.match(content.markup,/A &amp; B/);
    assert.equal(tree.root.findAllByType("svg").length,0);
  });
  await t.test("corner clipping tests the circle disc, not just its bounding square",async t=>{
    const component=renderSource('<drawing src="a.png">'+
      '<circle label="Outside" cx={-2} cy={-4} r={5} onClick={()=>({})}/>'+
      '<circle label="Visible" cx={-2} cy={-4} r={6} onClick={()=>({})}/></drawing>');
    let tree:any;
    await act(async()=>{tree=renderer.create(createElement(Drawing,{component,colors,events:{},image:{width:804,height:402}}));});
    t.after(async()=>{await act(async()=>tree.unmount());});
    const targets=tree.root.findAllByType("View").filter((v:any)=>v.props.accessibilityRole==="button");
    assert.deepEqual(targets.map((v:any)=>v.props.accessibilityLabel),["Visible"]);
    const {left,top,width,height}=targets[0].props.style[0];
    assert.deepEqual([left,top,width,height],[0,0,44,44]);
  });
  await t.test("clipped shapes, resize and declared keyboard and accessibility actions",async t=>{
    const calls:unknown[][]=[];
    const events={dispatch:(...args:unknown[])=>calls.push(args)};
    const plain=renderSource('<drawing><Rect x={0} y={0} width={10} height={10}/></drawing>');
    assert.equal((plain.children[0] as {tag:string}).tag,"rect");
    const component=renderSource('<drawing src="a.png" label="Map" onClick={(x,y)=>({})}>'+
      '<Rect x={0} y={0} width={10} height={10}/>'+
      '<circle label="Gone" cx={-20} cy={0} r={1} onClick={()=>({})}/>'+
      '<circle label="Edge" cx={0} cy={0} r={0} onClick={()=>({})}/>'+
      '<circle label="Move" cx={50} cy={50} r={1} onDrag={(x,y)=>({})}/></drawing>');
    const view=(width:number)=>createElement(Drawing,{component,colors,events,image:{width,height:100}});
    let tree:any;
    await act(async()=>{tree=renderer.create(createElement(Drawing,{component:plain,colors,events}));});
    const surface=tree.root.findAllByType("View").find((v:any)=>v.props.onLayout);
    await act(async()=>surface.props.onLayout({nativeEvent:{layout:{width:400}}}));
    assert.equal(tree.root.findByType("rect").props.width,10);
    await act(async()=>tree.update(view(200)));
    t.after(async()=>{await act(async()=>tree.unmount());});
    const target=(label:string)=>tree.root.findAllByType("View").find((v:any)=>v.props.accessibilityLabel===label)?.props;
    assert(!target("Gone"));
    assert.equal(tree.root.findByType("rect").props.width,20);
    await act(async()=>tree.update(view(400)));
    assert.equal(tree.root.findByType("rect").props.width,40);
    const edge=target("Edge"),move=target("Move"),map=target("Map");
    const {left,top,width,height}=edge.style[0];
    assert.deepEqual([left,top,width,height],[0,0,44,44]);
    assert.deepEqual(edge.accessibilityActions,[{name:"activate"}]);
    assert.deepEqual(move.accessibilityActions,[{name:"increment"},{name:"decrement"}]);
    const action=(p:any,actionName:string)=>p.onAccessibilityAction({nativeEvent:{actionName}});
    const key=(key:string)=>({key,preventDefault(){}});
    for(const p of [edge,map]){
      p.onKeyDown(key("Enter"));
      p.onKeyDown(key(" "));
      assert.equal(calls.length,1);
      p.onKeyUp(key(" "));
      action(p,"activate");
      action(p,"increment");
      assert.equal(calls.length,3);
      for(const args of calls.splice(0))assert.deepEqual(args.slice(1),p===map?[50,50]:[]);
    }
    for(const name of ["activate","increment","decrement"])action(move,name);
    assert.deepEqual(calls.splice(0).map(a=>a.slice(1)),[[51,50],[49,50]]);
    map.onLayout({nativeEvent:{layout:{width:400,height:100}}});
    const pointer=(x:number,touches=1)=>({nativeEvent:{pageX:x,pageY:25,locationX:x,locationY:25,touches:Array(touches)}});
    for(const event of [pointer(100),pointer(108),pointer(101,2),null]){
      map.onResponderGrant(pointer(100));
      if(event)map.onResponderMove(event);else map.onResponderTerminate();
      map.onResponderRelease(pointer(100));
    }
    assert.deepEqual(calls.map(a=>a.slice(1)),[[25,25]]);
  });
});
