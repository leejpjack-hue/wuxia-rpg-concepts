import { VIEWPORT } from '../domain/ground.js';

/** Stable variation in world space, independent of which tiles are on screen. */
function tileVariation(i, j) {
  const value = Math.imul(i, 0x9e3779b1) ^ Math.imul(j, 0x85ebca77);
  return Math.imul(value ^ (value >>> 16), 0xc2b2ae3d) >>> 0;
}

function traceNaturalWall(c, sides, exposed, tileSize) {
  c.moveTo(sides[0][0], sides[0][1]);
  sides.forEach(([x1, y1, x2, y2], index) => {
    if (exposed[index]) {
      const dx = (x2 - x1) / tileSize, dy = (y2 - y1) / tileSize;
      const variation = tileVariation(x1 + index, y1);
      // Bamboo roots and rock lips can break the drawn edge by a few pixels.
      // The hero's 18-unit collision radius still sits outside this fringe.
      for (let point = 1; point < 12; point++) {
        const along = point * tileSize / 12;
        const uneven = ((variation >>> (point * 5 % 24)) & 15) - 6;
        c.lineTo(x1 + dx * along + dy * uneven, y1 + dy * along - dx * uneven);
      }
    }
    c.lineTo(x2, y2);
  });
  c.closePath();
}

function paintWallContact(c, edges, style, tileSize) {
  for (const [x1, y1, x2, y2] of edges) {
    // Edges face clockwise around the wall. The shadow falls on the road.
    const dx = (x2 - x1) / tileSize, dy = (y2 - y1) / tileSize;
    const width = style.wallPanel ? 20 : 26;
    const nx = dy * width, ny = -dx * width;
    const shade = c.createLinearGradient(x1, y1, x1 + nx, y1 + ny);
    shade.addColorStop(0, `${style.edgeShadow}bf`);
    shade.addColorStop(1, `${style.edgeShadow}00`);
    c.fillStyle = shade;
    c.fillRect(Math.min(x1, x2, x1 + nx), Math.min(y1, y2, y1 + ny),
      Math.abs(x2 - x1) + Math.abs(nx), Math.abs(y2 - y1) + Math.abs(ny));

    if (style.wallPanel) {
      c.fillStyle = `${style.edgeLight}b3`;
      c.fillRect(Math.min(x1, x2, x1 - dy * 4), Math.min(y1, y2, y1 + dx * 4),
        Math.abs(x2 - x1) + Math.abs(dy * 4), Math.abs(y2 - y1) + Math.abs(dx * 4));
      continue;
    }

    // Small stones and roots spill out of the shadow, well within the space
    // the hero's feet already leave between the sprite and the wall.
    const variation = tileVariation(x1, y1);
    for (let item = 0; item < 7; item++) {
      const grain = (variation >>> (item * 4)) & 15;
      const along = (item + .2 + grain / 24) * tileSize / 7;
      const out = 1 + grain % 5;
      const x = x1 + dx * along + dy * out;
      const y = y1 + dy * along - dx * out;
      c.beginPath();
      c.ellipse(x, y, 2 + grain / 3, 1 + grain / 8, grain * .37, 0, Math.PI * 2);
      c.fillStyle = item % 3 ? `${style.edgeShadow}ba` : `${style.edgeLight}b0`;
      c.fill();
    }
  }
}

function paintCitadelStone(c, image, scene, tiles, tileSize) {
  const [sx, sy, sw, sh] = scene.mazeStyle.wallPanel;
  const crop = [sx * image.naturalWidth, sy * image.naturalHeight,
    sw * image.naturalWidth, sh * image.naturalHeight];
  const faceHeight = tileSize * crop[3] / crop[2];
  for (const { i, j, left, top } of tiles) {
    c.drawImage(image, ...crop, left, top, tileSize, tileSize);
    c.fillStyle = '#401a18e8';
    c.fillRect(left, top, tileSize, tileSize);
    // Recess the carved panels into the wall rather than repeating full
    // bright bands, including deep within an already solid block.
    if ((i + 2 * j) % 3 === 0) continue;
    const faceTop = top + (tileSize - faceHeight) / 2;
    c.fillStyle = '#70492e';
    c.fillRect(left + 8, faceTop - 5, tileSize - 16, faceHeight + 10);
    c.drawImage(image, ...crop, left + 12, faceTop, tileSize - 24, faceHeight);
  }
}

function paintWallProps(c, image, scene, tiles, tileSize) {
  const { blockerFilter = 'none', blockerCrop: crop, mazeStyle } = scene;
  const sw = image.naturalWidth * (crop?.[2] ?? 1);
  const sh = image.naturalHeight * (crop?.[3] ?? 1);
  c.filter = blockerFilter;
  for (const { i, j, left, top } of tiles) {
    const variation = tileVariation(i, j);
    const x = mazeStyle ? ((variation & 31) / 31 - .5) * .35 : 0;
    const y = mazeStyle ? ((variation >>> 5 & 31) / 31 - .5) * .28 : 0;
    const propScale = mazeStyle ? (mazeStyle.propScale ?? 1.5) + ((variation >>> 10 & 31) / 31 - .5) * .32 : 1.12;
    const size = tileSize * propScale;
    const w = sw * size / Math.max(sw, sh), h = sh * size / Math.max(sw, sh);
    c.save();
    c.translate(left + tileSize * (.5 + x), top + tileSize * (.5 + y));
    if (mazeStyle) c.rotate(((variation >>> 15 & 31) / 31 - .5) * .52);
    const flip = mazeStyle ? variation & 0x100000 : (i + j) % 2;
    c.scale(flip ? -1 : 1, 1);
    if (crop) {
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
    } else c.drawImage(image, -w / 2, -h / 2, w, h);
    c.restore();
  }
}

/** Draw a continuous wall mass from the same tiles the collision map uses. */
export function paintMazeWalls(c, maze, cam, image, scene = {}) {
  const { mazeStyle } = scene;
  const { tile: T, ox, oy, tw, th } = maze;
  // Include a neighboring tile so props overlap beyond the viewport.
  const border = mazeStyle ? 1 : 0;
  const i0 = Math.max(-border, Math.floor((cam.x - ox) / T) - 1);
  const i1 = Math.min(tw - 1 + border, Math.floor((cam.x + VIEWPORT.width - ox) / T) + 1);
  const j0 = Math.max(-border, Math.floor((cam.y - oy) / T) - 1);
  const j1 = Math.min(th - 1 + border, Math.floor((cam.y + VIEWPORT.height - oy) / T) + 1);
  const tiles = [], edges = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    if (!maze.isWallTile(i, j)) continue;
    const left = ox + i * T, top = oy + j * T;
    const right = left + T, bottom = top + T;
    const tile = { i, j, left, top };
    tiles.push(tile);
    if (!mazeStyle) continue;
    tile.sides = [[left, top, right, top], [right, top, right, bottom],
      [right, bottom, left, bottom], [left, bottom, left, top]];
    tile.exposed = [!maze.isWallTile(i, j - 1), !maze.isWallTile(i + 1, j),
      !maze.isWallTile(i, j + 1), !maze.isWallTile(i - 1, j)];
    tile.sides.forEach((side, index) => { if (tile.exposed[index]) edges.push(side); });
  }
  c.save();
  c.translate(-cam.x, -cam.y);
  if (mazeStyle) {
    // Clip the mass once. Neighboring clumps can overlap across internal
    // joins. Only the small fringe along exposed sides breaks the silhouette.
    c.save();
    c.beginPath();
    for (const { left, top, sides, exposed } of tiles) {
      if (mazeStyle.wallPanel || !exposed.some(Boolean)) c.rect(left, top, T, T);
      else traceNaturalWall(c, sides, exposed, T);
    }
    c.fillStyle = mazeStyle.wall;
    c.fill();
    c.clip();
    if (image) {
      if (mazeStyle.wallPanel) paintCitadelStone(c, image, scene, tiles, T);
      else paintWallProps(c, image, scene, tiles, T);
    }
    c.restore();
    paintWallContact(c, edges, mazeStyle, T);
  } else {
    c.fillStyle = '#08130fb3';
    for (const { left, top } of tiles) {
      c.beginPath();
      c.ellipse(left + T * .5, top + T * .55, T * .46, T * .43, 0, 0, Math.PI * 2);
      c.fill();
    }
    if (image) paintWallProps(c, image, scene, tiles, T);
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
