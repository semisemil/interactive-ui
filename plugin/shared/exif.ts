function check(condition: unknown): asserts condition {
  if (!condition) throw Error("Invalid or unsupported image format or dimensions.");
}

// All offsets below are relative to a bounded chunk, never the enclosing file.
export function readOrientation(length: number, byte: (i:number)=>number) {
  check(length >= 8);
  const order = byte(0)*256 + byte(1);
  check(order === 0x4949 || order === 0x4d4d);
  const u16 = (p: number) => order === 0x4949 ? byte(p) + 256*byte(p+1) : 256*byte(p) + byte(p+1);
  const u32 = (p: number) => order === 0x4949 ? u16(p) + 65536*u16(p+2) : 65536*u16(p) + u16(p+2);
  const d = u32(4);
  check(u16(2) === 42 && d >= 8 && d + 2 <= length);
  const end = d + 2 + 12 * u16(d);
  check(end + 4 <= length);
  let orientation, offset = -1;
  for (let e = d + 2; e < end; e += 12) {
    if (u16(e) !== 0x112) continue;
    check(!orientation && u16(e + 2) === 3 && u32(e + 4) === 1);
    offset = e + (order === 0x4949 ? 8 : 9);
    orientation = u16(e + 8);
    check(orientation >= 1 && orientation <= 8);
  }
  return {orientation:orientation ?? 1, offset};
}
