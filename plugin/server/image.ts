import { readOrientation } from "../shared/exif.ts";
import { crc32 } from "node:zlib";
import { imageFormat, imageLimit, imageMaxPixels, imageMaxSide, type ImageData, type ImageFormat } from "../shared/image.ts";
import { readWorkspaceFile } from "./workspace-file.ts";

type Size = { width: number; height: number };

function check(condition: unknown): asserts condition {
  if (!condition) throw Error("Invalid or unsupported image format or dimensions.");
}

function oriented({ width, height }: Size, orientation = 1) {
  check(width > 0 && height > 0 && width <= imageMaxSide && height <= imageMaxSide && width * height <= imageMaxPixels);
  return orientation >= 5 ? { width: height, height: width } : { width, height };
}

function tiff(data: Buffer) {
  return readOrientation(data.length, i => data[i]).orientation;
}

function png(data: Buffer) {
  check(data.length >= 33 && data.readBigUInt64BE() === 0x89504e470d0a1a0an &&
    data.readUInt32BE(8) === 13 && data.toString("latin1", 12, 16) === "IHDR");
  const size = { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  let orientation, idat = false, ended = false;
  for (let c = 8; ; ) {
    check(data.length - c >= 12);
    const n = data.readUInt32BE(c), b = c + 8;
    check(n <= data.length - c - 12);
    const type = data.toString("latin1", c + 4, b);
    if (type === "IHDR") check(c === 8);
    if (type === "eXIf") {
      check(!idat && !orientation && crc32(data.subarray(c + 4, b + n)) === data.readUInt32BE(b + n));
      orientation = tiff(data.subarray(b, b + n));
    }
    if (type === "IDAT") {
      check(!ended);
      idat = true;
    } else if (idat) ended = true;
    c += n + 12;
    if (type === "IEND") {
      check(idat && n === 0 && c === data.length);
      return oriented(size, orientation);
    }
  }
}

function gif(data: Buffer) {
  check(data.length >= 13 && /^GIF8[79]a$/.test(data.toString("latin1", 0, 6)));
  const width = data.readUInt16LE(6), height = data.readUInt16LE(8);
  const table = (flags: number) => flags & 128 ? 6 << (flags & 7) : 0;
  let p = 13 + table(data[10]), frame = false;
  for (;;) {
    check(p < data.length);
    const marker = data[p++];
    if (marker === 0x3b) {
      check(frame && p === data.length);
      return oriented({ width, height });
    }
    if (marker === 0x21) {
      check(p < data.length);
      p++;
    } else {
      check(marker === 0x2c && p + 9 <= data.length);
      const w = data.readUInt16LE(p + 4), h = data.readUInt16LE(p + 6);
      check(w && h && w + data.readUInt16LE(p) <= width && h + data.readUInt16LE(p + 2) <= height);
      p += 9 + table(data[p + 8]);
      check(p < data.length);
      p++; // LZW minimum code size
      frame = true;
    }
    for (;;) {
      check(p < data.length);
      const n = data[p++];
      if (!n) break;
      check(n <= data.length - p);
      p += n;
    }
  }
}

const exif = Buffer.from("Exif\0\0");
function jpeg(data: Buffer) {
  check(data.length >= 2 && data.readUInt16BE() === 0xffd8);
  let size: Size | undefined, orientation, sof = 0, precision = 0, scanned = false;
  const sofIds = new Set<number>();
  for (let p = 2; ; ) {
    if (scanned) p = data.indexOf(0xff, p);
    check(p >= 0 && p < data.length && data[p] === 0xff);
    while (p < data.length && data[p] === 0xff) p++;
    check(p < data.length);
    const marker = data[p++];
    if (marker === 0xd9) {
      check(scanned && size);
      return oriented(size, orientation);
    }
    if (marker === 1 || (marker >= 0xd0 && marker <= 0xd7) || (scanned && !marker)) continue;
    check(marker && marker !== 0xd8 && p + 2 <= data.length);
    const n = data.readUInt16BE(p);
    check(n >= 2 && p + n <= data.length);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      check(!size && n >= 8);
      sof = marker;
      precision = data[p + 2];
      if (sof === 0xc0) check(precision === 8);
      else if ((sof & 3) === 3) check(precision >= 2 && precision <= 16);
      else check(precision === 8 || precision === 12);
      const components = data[p + 7];
      check(components && n === 8 + 3 * components);
      for (let i = 0; i < components; i++) sofIds.add(data[p + 8 + 3 * i]);
      check(sofIds.size === components);
      size = { width: data.readUInt16BE(p + 5), height: data.readUInt16BE(p + 3) };
    } else if (!scanned && marker === 0xe1 && n >= 8 && data.subarray(p + 2, p + 8).equals(exif)) {
      check(!orientation);
      orientation = tiff(data.subarray(p + 8, p + n));
    } else if (marker === 0xda) {
      check(size && n >= 8 && n === 6 + 2 * data[p + 2] && data[p + 2] <= Math.min(4, sofIds.size));
      // T.81 Table B.3: the SOF process determines the meaning of each scan field.
      const process = sof & 3;
      const maxDC = sof === 0xc0 ? 1 : 3, maxAC = process === 3 ? 0 : maxDC;
      const scanIds = new Set<number>();
      for (let i = p + 3; i < p + n - 3; i += 2) {
        const id = data[i], tables = data[i + 1];
        check(sofIds.has(id) && !scanIds.has(id) && (tables >> 4) <= maxDC && (tables & 15) <= maxAC);
        scanIds.add(id);
      }
      const ss = data[p+n-3], se = data[p+n-2], approximation = data[p+n-1];
      const ah = approximation >> 4, al = approximation & 15;
      if (process === 3) {
        check((sof & 4 ? ss === 0 : ss >= 1 && ss <= 7) && se === 0 && ah === 0 && al < precision);
      } else if (process === 2) {
        check((ss === 0 && se === 0) || (ss >= 1 && ss <= se && se <= 63 && scanIds.size === 1));
        check(ah <= 13 && al <= 13);
      } else {
        check(ss === 0 && se === 63 && ah === 0 && al === 0);
      }
      scanned = true;
    }
    p += n;
  }
}

function* chunks(data: Buffer, c: number) {
  while (c < data.length) {
    check(c + 8 <= data.length);
    const n = data.readUInt32LE(c + 4), b = c + 8, next = b + n + n % 2;
    check(next <= data.length && (!(n % 2) || data[b + n] === 0));
    yield { type: data.toString("latin1", c, c + 4), body: data.subarray(b, b + n), c };
    c = next;
  }
}

function frameSize(type: string, b: Buffer): Size | undefined {
  if (type === "VP8 ") {
    check(b.length >= 10 && !(b[0] & 1) && b.readUIntBE(3, 3) === 0x9d012a);
    return { width: b.readUInt16LE(6) & 0x3fff, height: b.readUInt16LE(8) & 0x3fff };
  }
  if (type === "VP8L") {
    check(b.length >= 5 && b[0] === 0x2f);
    const v = b.readUInt32LE(1);
    check((v >>> 29) === 0);
    return { width: 1 + (v & 0x3fff), height: 1 + ((v >>> 14) & 0x3fff) };
  }
}

function checkAlpha(body: Buffer, width: number, height: number) {
  check(body.length >= 1);
  const header = body[0], compression = header & 3;
  // Readers ignore the two high reserved bits.
  check(((header >>> 4) & 3) <= 1 && compression <= 1);
  // RFC 9649 §2.7.1.2: compressed alpha inherits the frame dimensions, without a VP8L header.
  if (compression === 0) check(body.length === 1 + width * height);
  else check(body.length >= 2);
}

function animationFrame(b: Buffer, canvas: Size, alphaAllowed: boolean) {
  check(b.length >= 16);
  const w = b.readUIntLE(6, 3) + 1, h = b.readUIntLE(9, 3) + 1;
  check(2 * b.readUIntLE(0, 3) + w <= canvas.width && 2 * b.readUIntLE(3, 3) + h <= canvas.height);
  let found = false, alpha = false;
  for (const { type, body } of chunks(b, 16)) {
    if (alpha && !found) check(type === "VP8 ");
    check(!["ANIM", "ANMF", "VP8X", "ICCP", "EXIF", "XMP "].includes(type));
    if (type === "ALPH") {
      check(alphaAllowed && !alpha && !found);
      checkAlpha(body, w, h);
      alpha = true;
      continue;
    }
    const size = frameSize(type, body);
    if (size) {
      check(!found && w === size.width && h === size.height);
      found = true;
    }
  }
  check(found);
}

function webp(data: Buffer) {
  check(data.length >= 12 && data.toString("latin1", 0, 4) === "RIFF" &&
    data.readUInt32LE(4) + 8 === data.length && data.toString("latin1", 8, 12) === "WEBP");
  let canvas: Size | undefined, orientation, flags = 0, anim = false, found = false;
  let profile = false, alpha = false;
  for (const { type, body: b, c } of chunks(data, 12)) {
    if (alpha && !found) check(type === "VP8 ");
    if (type === "VP8X") {
      check(c === 12 && b.length === 10);
      flags = b[0];
      canvas = { width: 1 + b.readUIntLE(4, 3), height: 1 + b.readUIntLE(7, 3) };
    } else if (type === "ICCP") {
      check((flags & 0x20) && !profile && !anim && !alpha && !found);
      profile = true;
    } else if (type === "ALPH") {
      check(canvas && (flags & 0x10) && !(flags & 2) && !alpha && !found);
      checkAlpha(b, canvas.width, canvas.height);
      alpha = true;
    } else if (type === "EXIF") {
      check(flags & 8 && !orientation);
      orientation = tiff(b.subarray(0, 6).equals(exif) ? b.subarray(6) : b);
    } else if (type === "ANIM") {
      check(flags & 2 && !anim && b.length === 6);
      anim = true;
    } else if (type === "ANMF") {
      check(anim && canvas);
      animationFrame(b, canvas, !!(flags & 0x10));
      found = true;
    } else {
      const size = frameSize(type, b);
      if (!size) continue;
      // Lossless pixels carry their own alpha. Lossy stills need a separate plane.
      if (type === "VP8 ") check(alpha === !!(flags & 0x10));
      check(!(flags & 2) && !found && (!canvas || (size.width === canvas.width && size.height === canvas.height)));
      canvas = size;
      found = true;
    }
  }
  check(found && canvas && !!(flags & 8) === !!orientation && !!(flags & 0x20) === profile);
  return oriented(canvas, orientation);
}

const readers: Record<ImageFormat, (data: Buffer) => Size> = { png, jpeg, gif, webp };

export async function readImage(cwd: string, path: string): Promise<ImageData> {
  const { bytes, format } = await readWorkspaceFile(cwd, path, imageLimit, imageFormat);
  const size = readers[format](bytes);
  // The reader bounds dimensions and bytes. Buffer emits canonical base64.
  return { ...size, uri: "data:image/" + format + ";base64," + bytes.toString("base64") };
}
