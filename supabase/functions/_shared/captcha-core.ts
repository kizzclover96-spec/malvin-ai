export const CAPTCHA_SYMBOLS = ['circle', 'diamond', 'heart', 'hexagon', 'star', 'square', 'triangle'] as const;
export type CaptchaSymbol = typeof CAPTCHA_SYMBOLS[number];

const WIDTH = 224;
const HEIGHT = 224;
const CELL = 72;

function randomInt(max: number): number {
  if (!Number.isInteger(max) || max < 1 || max > 0x1_0000_0000) throw new RangeError('Invalid random range.');
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const sample = new Uint32Array(1);
  do crypto.getRandomValues(sample); while (sample[0] >= limit);
  return sample[0] % max;
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

function setPixel(pixels: Uint8Array, x: number, y: number, color: readonly [number, number, number]) {
  if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return;
  const offset = (y * WIDTH + x) * 3;
  pixels[offset] = color[0]; pixels[offset + 1] = color[1]; pixels[offset + 2] = color[2];
}

function line(pixels: Uint8Array, x0: number, y0: number, x1: number, y1: number, color: readonly [number, number, number], thickness = 1) {
  const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
  let error = dx + dy;
  for (;;) {
    for (let oy = -thickness; oy <= thickness; oy++) for (let ox = -thickness; ox <= thickness; ox++) setPixel(pixels, x0 + ox, y0 + oy, color);
    if (x0 === x1 && y0 === y1) break;
    const twice = 2 * error;
    if (twice >= dy) { error += dy; x0 += sx; }
    if (twice <= dx) { error += dx; y0 += sy; }
  }
}

function polygon(pixels: Uint8Array, points: Array<[number, number]>, color: readonly [number, number, number]) {
  let minY = HEIGHT, maxY = 0;
  for (const [, y] of points) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  for (let y = minY; y <= maxY; y++) {
    const intersections: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const [x1, y1] = points[i]; const [x2, y2] = points[(i + 1) % points.length];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) intersections.push(Math.round(x1 + (y - y1) * (x2 - x1) / (y2 - y1)));
    }
    intersections.sort((a, b) => a - b);
    for (let i = 0; i + 1 < intersections.length; i += 2) for (let x = intersections[i]; x <= intersections[i + 1]; x++) setPixel(pixels, x, y, color);
  }
}

function drawSymbol(pixels: Uint8Array, symbol: CaptchaSymbol, cx: number, cy: number, color: readonly [number, number, number], scale: number) {
  const r = Math.round(19 * scale);
  if (symbol === 'circle') {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) setPixel(pixels, cx + x, cy + y, color);
  } else if (symbol === 'square') {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) setPixel(pixels, cx + x, cy + y, color);
  } else if (symbol === 'diamond') {
    polygon(pixels, [[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]], color);
  } else if (symbol === 'triangle') {
    polygon(pixels, [[cx, cy - r], [cx + r, cy + r], [cx - r, cy + r]], color);
  } else if (symbol === 'hexagon') {
    polygon(pixels, [[cx - r, cy], [cx - r / 2, cy - r], [cx + r / 2, cy - r], [cx + r, cy], [cx + r / 2, cy + r], [cx - r / 2, cy + r]], color);
  } else if (symbol === 'star') {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < 10; i++) { const angle = -Math.PI / 2 + i * Math.PI / 5; const length = i % 2 ? r * 0.43 : r; pts.push([cx + Math.round(Math.cos(angle) * length), cy + Math.round(Math.sin(angle) * length)]); }
    polygon(pixels, pts, color);
  } else {
    // Solid heart silhouette from two lobes and a tapered lower half.
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      const nx = x / r, ny = y / r;
      const equation = (nx * nx + ny * ny - 1) ** 3 - nx * nx * ny ** 3;
      if (equation <= 0) setPixel(pixels, cx + x, cy + y + Math.round(r * 0.18), color);
    }
  }
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function u32be(value: number): Uint8Array { return new Uint8Array([value >>> 24, value >>> 16, value >>> 8, value]); }
function concat(parts: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(parts.reduce((sum, item) => sum + item.length, 0));
  let offset = 0; for (const item of parts) { result.set(item, offset); offset += item.length; }
  return result;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const name = new TextEncoder().encode(type);
  return concat([u32be(data.length), name, data, u32be(crc32(concat([name, data])))]);
}

async function encodePng(rgb: Uint8Array): Promise<Uint8Array> {
  if (rgb.length !== WIDTH * HEIGHT * 3) throw new Error('Invalid CAPTCHA raster size.');
  const scanlines = new Uint8Array((WIDTH * 3 + 1) * HEIGHT);
  for (let y = 0; y < HEIGHT; y++) scanlines.set(rgb.subarray(y * WIDTH * 3, (y + 1) * WIDTH * 3), y * (WIDTH * 3 + 1) + 1);
  const stream = new Blob([scanlines]).stream().pipeThrough(new CompressionStream('deflate'));
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
  const header = concat([u32be(WIDTH), u32be(HEIGHT), new Uint8Array([8, 2, 0, 0, 0])]);
  return concat([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', compressed), chunk('IEND', new Uint8Array())]);
}

export async function renderSymbolCaptcha(): Promise<{ target: CaptchaSymbol; answerPosition: number; png: Uint8Array }> {
  const target = CAPTCHA_SYMBOLS[randomInt(CAPTCHA_SYMBOLS.length)];
  const answerPosition = randomInt(9);
  const distractors = CAPTCHA_SYMBOLS.filter((symbol) => symbol !== target);
  const symbols = Array.from({ length: 9 }, (_, i) => i === answerPosition ? target : distractors[randomInt(distractors.length)]);
  // Shuffle all cells after choosing the correct position, without deriving pixels or labels from client input.
  for (let i = symbols.length - 1; i > 0; i--) { const j = randomInt(i + 1); [symbols[i], symbols[j]] = [symbols[j], symbols[i]]; }
  const actualPosition = symbols.indexOf(target);
  const pixels = new Uint8Array(WIDTH * HEIGHT * 3);
  const noise = randomBytes(WIDTH * HEIGHT);
  for (let i = 0; i < WIDTH * HEIGHT; i++) { const shade = 245 + noise[i] % 8; pixels[i * 3] = shade; pixels[i * 3 + 1] = shade; pixels[i * 3 + 2] = Math.min(255, shade + 2); }
  const grid: readonly [number, number, number] = [172, 190, 208];
  for (const x of [CELL, CELL * 2]) for (let y = 0; y < HEIGHT; y++) setPixel(pixels, x, y, grid);
  for (const y of [CELL, CELL * 2]) for (let x = 0; x < WIDTH; x++) setPixel(pixels, x, y, grid);
  for (let i = 0; i < 9; i++) {
    const col = i % 3, row = Math.floor(i / 3);
    const cx = col * CELL + CELL / 2 + 4 + randomInt(9) - 4;
    const cy = row * CELL + CELL / 2 + 4 + randomInt(9) - 4;
    const c: [number, number, number] = [25 + randomInt(35), 43 + randomInt(35), 67 + randomInt(35)];
    drawSymbol(pixels, symbols[i], cx, cy, c, 0.82 + randomInt(37) / 100);
    if (randomInt(2)) line(pixels, col * CELL + 12, row * CELL + 16 + randomInt(38), col * CELL + 56, row * CELL + 16 + randomInt(38), [210, 216, 226], 0);
  }
  return { target, answerPosition: actualPosition, png: await encodePng(pixels) };
}

export function randomChallengeId(): string { return crypto.randomUUID(); }
