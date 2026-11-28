import { VIEWPORT } from '../domain/ground.js';

/** One irregular prop per collision tile, anchored in world space while the camera pans. */
export function paintMazeWalls(c, maze, cam, image, scene = {}) {
  const { blockerFilter = 'none', blockerCrop, mazeStyle } = scene;
  const T = maze.tile;
  // The grid is inset from the world edges. Render solid foliage in that margin too.
  const border = mazeStyle ? 1 : 0;
  const i0 = Math.max(-border, Math.floor((cam.x - maze.ox) / T) - 1);
  const i1 = Math.min(maze.tw - 1 + border, Math.floor((cam.x + VIEWPORT.width - maze.ox) / T) + 1);
  const j0 = Math.max(-border, Math.floor((cam.y - maze.oy) / T) - 1);
  const j1 = Math.min(maze.th - 1 + border, Math.floor((cam.y + VIEWPORT.height - maze.oy) / T) + 1);
  c.save();
  c.translate(-cam.x, -cam.y);
  const edges = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    if (!maze.isWallTile(i, j)) continue;
    const left = maze.ox + i * T, top = maze.oy + j * T;
    const right = left + T, bottom = top + T;
    c.save();
    if (mazeStyle) {
      c.beginPath();
      c.rect(left, top, T, T);
      c.clip();
      c.fillStyle = mazeStyle.wall;
      c.fillRect(left, top, T, T);
    }
    c.translate(left + T / 2, top + T / 2);
    const panel = mazeStyle?.wallPanel;
    if (!panel) {
      c.fillStyle = '#08130fb3';
      c.beginPath();
      c.ellipse(0, T * .05, T * .46, T * .43, 0, 0, Math.PI * 2);
      c.fill();
    }
    if (image) {
      const crop = panel || blockerCrop;
      const sw = image.naturalWidth * (crop?.[2] ?? 1);
      const sh = image.naturalHeight * (crop?.[3] ?? 1);
      const size = T * (panel ? .94 : (mazeStyle?.propScale ?? 1.12));
      const scale = size / Math.max(sw, sh);
      const w = sw * scale, h = sh * scale;
      c.scale((i + j) % 2 ? -1 : 1, 1);
      if (panel) {
        // Use the relief's stone texture under a lacquer tint for the backing.
        const sx = crop[0] * image.naturalWidth, sy = crop[1] * image.naturalHeight;
        c.drawImage(image, sx, sy, sw, sh, -T / 2, -T / 2, T, T);
        c.fillStyle = '#401a18de';
        c.fillRect(-T / 2, -T / 2, T, T);
        c.fillStyle = '#a57448';
        c.fillRect(-T / 2, -h / 2 - 5, T, h + 10);
        c.fillStyle = '#5f3c2b';
        c.fillRect(-T / 2, -h / 2 + 1, T, h - 2);
        c.filter = 'brightness(.86)';
        c.drawImage(image, sx, sy, sw, sh, -w / 2, -h / 2, w, h);
      } else if (crop) {
        c.filter = blockerFilter;
        c.beginPath();
        for (let n = 0; n < 16; n++) {
          const angle = n / 16 * Math.PI * 2;
          const radius = size * (.44 + .035 * Math.sin(n * 5 + i + j));
          const px = Math.cos(angle) * radius, py = Math.sin(angle) * radius;
          if (!n) c.moveTo(px, py); else c.lineTo(px, py);
        }
        c.closePath();
        c.clip();
        c.drawImage(image, crop[0] * image.naturalWidth, crop[1] * image.naturalHeight, sw, sh, -w / 2, -h / 2, w, h);
      } else {
        c.filter = blockerFilter;
        c.drawImage(image, -w / 2, -h / 2, w, h);
      }
    }
    c.restore();
    if (!mazeStyle) continue;
    if (!maze.isWallTile(i, j - 1)) edges.push([left, top, right, top]);
    if (!maze.isWallTile(i + 1, j)) edges.push([right, top, right, bottom]);
    if (!maze.isWallTile(i, j + 1)) edges.push([right, bottom, left, bottom]);
    if (!maze.isWallTile(i - 1, j)) edges.push([left, bottom, left, top]);
  }
  if (edges.length) {
    // Stroke after the props so the ground edge stays visible through each turn.
    c.beginPath();
    for (const [x1, y1, x2, y2] of edges) {
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
    }
    c.lineCap = 'square';
    c.strokeStyle = mazeStyle.edgeShadow;
    c.lineWidth = 14;
    c.stroke();
    c.strokeStyle = mazeStyle.edgeLight;
    c.lineWidth = 4;
    c.stroke();
  }
  c.restore();
}

/** Mirror a ground-only sample on both axes so the road has no tile seams. */
export function mazeRoadPattern(document, ctx, image, style) {
  const tile = document.createElement('canvas');
  const [width, height] = style.groundSize;
  tile.width = width * 2;
  tile.height = height * 2;
  const paint = tile.getContext('2d');
  const { naturalWidth: w, naturalHeight: h } = image;
  const [sx, sy, sw, sh] = style.groundCrop;
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
    paint.save();
    paint.translate(x * 2 * width, y * 2 * height);
    paint.scale(x ? -1 : 1, y ? -1 : 1);
    paint.drawImage(image, w * sx, h * sy, w * sw, h * sh, 0, 0, width, height);
    paint.restore();
  }
  paint.fillStyle = style.tint;
  paint.fillRect(0, 0, tile.width, tile.height);
  return ctx.createPattern(tile, 'repeat');
}
