import { VIEWPORT } from '../domain/ground.js';

/** One irregular prop per collision tile, anchored in world space while the camera pans. */
export function paintMazeWalls(c, maze, cam, image, filter = 'none', crop = null, showFootprint = false) {
  const T = maze.tile;
  // The grid is inset from the world edges. Render solid foliage in that margin too.
  const border = showFootprint ? 1 : 0;
  const i0 = Math.max(-border, Math.floor((cam.x - maze.ox) / T) - 1);
  const i1 = Math.min(maze.tw - 1 + border, Math.floor((cam.x + VIEWPORT.width - maze.ox) / T) + 1);
  const j0 = Math.max(-border, Math.floor((cam.y - maze.oy) / T) - 1);
  const j1 = Math.min(maze.th - 1 + border, Math.floor((cam.y + VIEWPORT.height - maze.oy) / T) + 1);
  c.save();
  c.translate(-cam.x, -cam.y);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    if (!maze.isWallTile(i, j)) continue;
    const x = maze.ox + (i + .5) * T, y = maze.oy + (j + .5) * T;
    c.save();
    if (showFootprint) {
      c.beginPath();
      c.rect(x - T / 2, y - T / 2, T, T);
      c.clip();
      c.fillStyle = '#25392a';
      c.fillRect(x - T / 2, y - T / 2, T, T);
    }
    c.translate(x, y);
    // Keep an organic base and contact shadow; no rectangular fill or bright tile cap.
    c.fillStyle = '#08130fb3';
    c.beginPath(); c.ellipse(0, T * .05, T * .46, T * .43, 0, 0, Math.PI * 2); c.fill();
    if (image) {
      const flip = (i * 7 + j * 3) % 2 ? -1 : 1;
      const ratio = (crop ? crop[2] * image.naturalWidth / (crop[3] * image.naturalHeight) : image.naturalWidth / image.naturalHeight) || 1;
      const size = T * 1.12;
      const w = ratio >= 1 ? size : size * ratio;
      const h = ratio >= 1 ? size / ratio : size;
      c.scale(flip, 1);
      c.filter = filter;
      if (crop) {
        // Existing granite-and-pine detail matches the stone acts. Clip its opaque
        // ground plate to a rough boulder silhouette rather than a square tile.
        c.beginPath();
        for (let n = 0; n < 16; n++) {
          const angle = n / 16 * Math.PI * 2;
          const radius = size * (.44 + .035 * Math.sin(n * 5 + i + j));
          const px = Math.cos(angle) * radius, py = Math.sin(angle) * radius;
          if (!n) c.moveTo(px, py); else c.lineTo(px, py);
        }
        c.closePath(); c.clip();
        const [sx, sy, sw, sh] = crop;
        c.drawImage(image, sx * image.naturalWidth, sy * image.naturalHeight,
          sw * image.naturalWidth, sh * image.naturalHeight, -w / 2, -h / 2, w, h);
      } else c.drawImage(image, -w / 2, -h / 2, w, h);
    }
    c.restore();
    if (!showFootprint) continue;
    // Draw only the sides that touch the road. Internal tile joins stay hidden.
    c.beginPath();
    const left = x - T / 2, right = x + T / 2, top = y - T / 2, bottom = y + T / 2;
    if (!maze.isWallTile(i, j - 1)) { c.moveTo(left, top); c.lineTo(right, top); }
    if (!maze.isWallTile(i + 1, j)) { c.moveTo(right, top); c.lineTo(right, bottom); }
    if (!maze.isWallTile(i, j + 1)) { c.moveTo(right, bottom); c.lineTo(left, bottom); }
    if (!maze.isWallTile(i - 1, j)) { c.moveTo(left, bottom); c.lineTo(left, top); }
    c.lineCap = 'square';
    c.strokeStyle = '#342e20';
    c.lineWidth = 14;
    c.stroke();
    c.strokeStyle = '#80704a';
    c.lineWidth = 4;
    c.stroke();
  }
  c.restore();
}

/** Mirror a ground-only sample on both axes so the road has no tile seams. */
export function jadeGateRoadPattern(document, ctx, image) {
  const tile = document.createElement('canvas');
  const width = 340, height = 112;
  tile.width = width * 2;
  tile.height = height * 2;
  const paint = tile.getContext('2d');
  const { naturalWidth: w, naturalHeight: h } = image;
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
    paint.save();
    paint.translate(x * 2 * width, y * 2 * height);
    paint.scale(x ? -1 : 1, y ? -1 : 1);
    paint.drawImage(image, w * .363, h * .414, w * .197, h * .108, 0, 0, width, height);
    paint.restore();
  }
  paint.fillStyle = 'rgba(142, 122, 88, .4)';
  paint.fillRect(0, 0, tile.width, tile.height);
  return ctx.createPattern(tile, 'repeat');
}
