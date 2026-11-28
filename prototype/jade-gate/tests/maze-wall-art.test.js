import test from 'node:test';
import assert from 'node:assert/strict';
import { paintMazeWalls } from '../src/presentation/maze-wall-art.js';

test('maze walls render whole props at tile scale, with biome lighting and stable world anchors', () => {
  const image = {naturalWidth:1024,naturalHeight:1024};
  const maze = {tile:320,tw:30,th:11,ox:160,oy:0,isWallTile:(i,j)=>i===2&&j===2};
  const render = cam => {
    const calls=[];
    const c={save(){},restore(){},translate:(...v)=>calls.push(['translate',...v]),scale(){},beginPath(){},ellipse(){},fill(){},
      drawImage:(...v)=>calls.push(['image',...v])};
    paintMazeWalls(c,maze,cam,image,{ blockerFilter: 'brightness(.52)' });
    assert.equal(c.filter,'brightness(.52)');
    return calls;
  };
  const first=render({x:0,y:0}),second=render({x:100,y:100});
  assert.deepEqual(first.find(c=>c[0]==='image'),second.find(c=>c[0]==='image'));
  const draw=first.find(c=>c[0]==='image');
  assert.equal(draw.length,6); // Entire source prop, no crop into its foliage/empty alpha.
  assert.equal(draw[4],320*1.12);
  assert(first.some(c=>c[0]==='translate'&&c[1]===960&&c[2]===800));
});

test('stone acts use reviewed granite details, and night bamboo lighting differs from daylight', async () => {
 const {ROAM_SCENES}=await import('../src/content/roam-scenes.js');
 assert.match(ROAM_SCENES['bamboo-crossing'].blockerFilter,/brightness/);
 assert.equal(ROAM_SCENES['jade-gate'].blockerCrop,undefined);
 for(const id of ['mount-canglan','meridian-citadel']){
  const scene=ROAM_SCENES[id];
  assert.equal(scene.blocker,'granite-pine-blocker');
  assert.equal(scene.blockerCrop,undefined,'the supplied prop renders whole, without a ground-plate crop');
 }
});

test('terrain edges mark the boundary with open ground across camera positions', async () => {
  const { ROAM_SCENES } = await import('../src/content/roam-scenes.js');
  const maze = {
    tile: 320, tw: 4, th: 3, ox: 0, oy: 0,
    isWallTile: (i, j) => j !== 1 || i < 1 || i > 2,
  };
  for (const id of ['jade-gate', 'bamboo-crossing', 'mount-canglan', 'meridian-citadel']) {
    const edges = [];
    const c = {
      save() {}, restore() {}, translate() {}, beginPath() {}, rect() {}, clip() {},
      fillRect() {}, ellipse() {}, fill() {}, moveTo() {}, lineTo() {}, closePath() {},
      createLinearGradient(...gradient) {
        edges.push(gradient);
        return { addColorStop() {} };
      },
    };
    paintMazeWalls(c, maze, { x: 110, y: 130 }, null, ROAM_SCENES[id]);
    // The ground shadows start at the true collision edge, fall into the
    // road, and leave its open join at x = 640 free of a crossing shadow.
    const width = ROAM_SCENES[id].mazeStyle.wallPanel ? 20 : 26;
    assert.deepEqual(edges, [
      [640, 320, 640, 320 + width], [960, 320, 960, 320 + width],
      [320, 320, 320 + width, 320], [960, 640, 960 - width, 640],
      [320, 640, 320, 640 - width], [640, 640, 640, 640 - width],
    ], id);
  }
});
