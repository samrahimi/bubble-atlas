// Each seam is described once and followed in reverse for its other half.
// Coordinates are in the original 100 x 100 picture, independent of display size.
const tab = [
  [50, 0],
  [50, 30],
  [50, 43, 68, 28, 68, 50],
  [68, 72, 50, 57, 50, 70],
  [50, 100],
];
const wave = [
  [50, 0],
  [50, 18],
  [50, 34, 28, 28, 28, 46],
  [28, 66, 68, 38, 68, 60],
  [68, 75, 50, 68, 50, 84],
  [50, 100],
];
const corner = [
  [38, 0],
  [38, 53],
  [38, 59, 41, 62, 47, 62],
  [100, 62],
];
const mirror = (pts) => pts.map((seg) => seg.map((n, i) => (i % 2 ? n : 100 - n)));
const swap = (pts) => pts.map((seg) => seg.map((_, i) => seg[i ^ 1]));
function reverse(seam) {
  const out = [seam.at(-1).slice(-2)];
  for (let i = seam.length - 1; i > 0; i--) {
    const s = seam[i];
    out.push([
      ...(s.length === 6 ? [...s.slice(2, 4), ...s.slice(0, 2)] : []),
      ...seam[i - 1].slice(-2),
    ]);
  }
  return out;
}
function halves(seam, special = false) {
  return [
    [...seam, ...(special ? [[100, 100]] : []), [0, 100], [0, 0]],
    [...reverse(seam), [100, 0], ...(special ? [] : [[100, 100]])],
  ];
}
const pairs = [
  halves(mirror(tab)),
  halves(tab).map(swap).reverse(),
  halves(corner, true).map(mirror).reverse(),
  halves(wave).map(swap),
  halves(tab),
  halves(mirror(tab)).map(swap),
];
// A large cap and two smaller pieces form the three-piece puzzles.
const triple = [
  [
    [0, 0],
    [100, 0],
    [100, 50],
    [70, 50],
    [58, 50, 69, 66, 50, 66],
    [31, 66, 42, 50, 30, 50],
    [0, 50],
  ],
  [
    [0, 50],
    [30, 50],
    [42, 50, 31, 66, 50, 66],
    [50, 100],
    [0, 100],
  ],
  [
    [50, 66],
    [69, 66, 58, 50, 70, 50],
    [100, 50],
    [100, 100],
    [50, 100],
  ],
];
const notch = [
  [0, 0],
  [50, 0],
  [50, 15],
  [50, 23, 65, 12, 65, 26],
  [65, 40, 50, 30, 50, 37],
  [50, 50],
  [37, 50],
  [30, 50, 40, 35, 26, 35],
  [12, 35, 23, 50, 15, 50],
  [0, 50],
];
const rotate = (path) => path.map((s) => s.map((_, i) => (i % 2 ? s[i - 1] : 100 - s[i + 1])));
const quarters = [notch];
for (let i = 0; i < 3; i++) quarters.push(rotate(quarters[i]));
export const loadArt = async (src) => {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
};
export function drawTile(ctx, img, pic, x, y, w, pad = 0.012) {
  const unit = img.naturalWidth / 3;
  ctx.drawImage(
    img,
    ((pic % 3) + pad) * unit,
    (Math.floor(pic / 3) + pad) * unit,
    unit * (1 - 2 * pad),
    unit * (1 - 2 * pad),
    x,
    y,
    w,
    w
  );
}
export function artTile(img, pic, size = 180) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = size;
  drawTile(tile.getContext('2d'), img, pic, 0, 0, size);
  return tile;
}
export function fragment(img, { pic, mask }, count) {
  const paths =
    count === 2 ? pairs[pic] : count === 3 ? (pic % 2 ? triple : triple.map(rotate)) : quarters;
  const use = paths.filter((_, i) => mask & (1 << i));
  const coords = use.flat(2);
  const extent = (axis) => {
    const points = coords.filter((_, i) => i % 2 === axis);
    return [Math.min(...points), Math.max(...points)];
  };
  const [l, r] = extent(0),
    [t, b] = extent(1);
  const canvas = document.createElement('canvas');
  const n = (canvas.width = canvas.height = 400);
  const scale = (n * 0.88) / Math.hypot(r - l, b - t);
  const ctx = canvas.getContext('2d');
  ctx.translate(n / 2, n / 2);
  ctx.scale(scale, scale);
  ctx.translate(-(r + l) / 2, -(t + b) / 2);
  ctx.lineJoin = 'round';
  ctx.imageSmoothingQuality = 'high';
  for (const path of use) {
    ctx.beginPath();
    ctx.moveTo(...path[0]);
    for (const s of path.slice(1))
      if (s.length === 2) ctx.lineTo(...s);
      else ctx.bezierCurveTo(...s);
    ctx.closePath();
    ctx.strokeStyle = '#473379';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = '#fffbea';
    ctx.lineWidth = 4.8;
    ctx.stroke();
    ctx.save();
    ctx.clip();
    drawTile(ctx, img, pic, 0, 0, 100);
    ctx.strokeStyle = '#fffc';
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.restore();
  }
  return canvas;
}
