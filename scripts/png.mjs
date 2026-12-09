import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

const table = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = table[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc(body));
  return Buffer.concat([length, body, sum]);
}
/** Writes RGBA pixels, scaled up by a whole number with nearest-neighbor, over a background. */
export function writePng(path, width, height, rgba, scale = 1, background = null) {
  const w = width * scale, h = height * scale;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const source = ((Math.floor(y / scale) * width) + Math.floor(x / scale)) * 4;
      const target = y * (w * 4 + 1) + 1 + x * 4;
      let [r, g, b, a] = rgba.slice(source, source + 4);
      if (background && a === 0) [r, g, b, a] = [...background, 255];
      raw[target] = r; raw[target + 1] = g; raw[target + 2] = b; raw[target + 3] = a;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0); header.writeUInt32BE(h, 4);
  header[8] = 8; header[9] = 6;
  writeFileSync(path, Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0)),
  ]));
}
