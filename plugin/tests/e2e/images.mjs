import {crc32} from 'node:zlib';

export async function imageFiles(page){
  const files={};
  // Chromium stores the tiny gradient as raw alpha and the larger flat plane as compressed alpha.
  const planes=await page.evaluate(()=>[4,32].map(width=>{
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=width/2;
    const ctx=canvas.getContext('2d');
    const pixels=ctx.createImageData(width,width/2);
    for(let i=0;i<width*width/2;i++)pixels.data.set([255,0,0,width===4?i*31:128],i*4);
    ctx.putImageData(pixels,0,0);
    return canvas.toDataURL('image/webp').split(',')[1];
  }));
  for(const [compression,encoded] of planes.entries()){
    const file=Buffer.from(encoded,'base64');
    const offset=file.indexOf('ALPH');
    if(offset<0 || (file[offset+8]&3)!==compression)throw Error('Unexpected WebP alpha encoding');
    files[compression?'compressed.webp':'raw.webp']=file;
    if(!compression){
      const length=file.readUInt32LE(offset+4);
      const empty=Buffer.concat([file.subarray(0,offset),chunk('ALPH',Buffer.alloc(0)),file.subarray(offset+8+length+length%2)]);
      empty.writeUInt32LE(empty.length-8,4);
      files['empty.webp']=empty;
    }
  }
  for(const height of [200,400]){
    const encoded=await page.evaluate(height=>{
      const canvas=document.createElement('canvas');
      canvas.width=400;canvas.height=height;
      const ctx=canvas.getContext('2d');
      ['#ff0000','#00ff00','#0000ff','#ffff00'].forEach((color,i)=>{
        ctx.fillStyle=color;
        const x=i%2*200,y=Math.floor(i/2)*height/2;
        ctx.fillRect(x,y,200,height/2);
        ctx.fillStyle='#000';ctx.font='24px sans-serif';ctx.fillText('ABCD'[i],x+90,y+55);
      });
      return ['png','jpeg','webp'].map(type=>canvas.toDataURL('image/'+type).split(',')[1]);
    },height);
    const [png,jpeg,webp]=encoded.map(s=>Buffer.from(s,'base64'));
    function tiff(n){
      const b=Buffer.from('49492a0008000000010012010300010000000000000000000000','hex');
      b[18]=n;
      return b;
    }
    for(let n=1;n<=8;n++){
      const exif=Buffer.concat([Buffer.from('eXIf'),tiff(n)]);
      const crc=Buffer.alloc(4);
      crc.writeUInt32BE(crc32(exif));
      const map=Buffer.concat([png.subarray(0,33),Buffer.from([0,0,0,26]),exif,crc,png.subarray(33)]);
      const mirror=Buffer.concat([jpeg.subarray(0,2),Buffer.from([255,225,0,34]),Buffer.from('Exif\0\0'),tiff(n),jpeg.subarray(2)]);
      const canvas=Buffer.alloc(10);
      canvas[0]=8;canvas.writeUIntLE(399,4,3);canvas.writeUIntLE(height-1,7,3);
      const extended=webp.toString('latin1',12,16)==='VP8X';
      if(extended)webp[20]|=8;
      const rotate=Buffer.concat([webp.subarray(0,12),extended?Buffer.alloc(0):chunk('VP8X',canvas),webp.subarray(12),chunk('EXIF',tiff(n))]);
      rotate.writeUInt32LE(rotate.length-8,4);
      const key=height+'-'+n;
      files[key+'.png']=map;
      files[key+'.jpg']=mirror;
      files[key+'.webp']=rotate;
    }
  }
  // 4x2 solid red VP8L test pattern, encoded with ffmpeg libwebp lossless.
  const lossless=Buffer.from('524946461c000000574542505650384c0f0000002f034000000710f58ffe0722a2ff0100','hex');
  const frame=Buffer.concat([Buffer.from('00000000000003000001000064000000','hex'),lossless.subarray(12)]);
  const animated=Buffer.concat([lossless.subarray(0,12),chunk('VP8X',Buffer.from('02000000030000010000','hex')),
    chunk('ANIM',Buffer.alloc(6)),chunk('ANMF',frame),chunk('ANMF',frame)]);
  animated.writeUInt32LE(animated.length-8,4);
  const broken=Buffer.from(files['200-1.png']);
  // The header walk succeeds but Chromium rejects this illegal bit depth.
  broken[24]=0;
  broken.writeUInt32BE(crc32(broken.subarray(12,29)),29);
  const rotate=files['200-3.webp'];
  const large=Buffer.concat([rotate,chunk('JUNK',Buffer.alloc(8388608-rotate.length-8))]);
  large.writeUInt32LE(large.length-8,4);
  return {...files,'broken.png':broken,'lossless.webp':lossless,'animated.webp':animated,'map.png':files['200-6.png'],'map.jpg':files['200-2.jpg'],'map.webp':rotate,'large.webp':large,
    'map.gif':Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64')};
}

function chunk(name,payload){
  const b=Buffer.alloc(8+payload.length+payload.length%2);
  b.write(name);b.writeUInt32LE(payload.length,4);payload.copy(b,8);
  return b;
}
