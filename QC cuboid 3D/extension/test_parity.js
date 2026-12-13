// node extension/test_parity.js -> so khớp kết quả JS với Python trên cùng dữ liệu + mọi profile
const fs = require('fs'), path = require('path'), assert = require('assert');
const QC = require('./qc_core.js');
const root = path.join(__dirname, '..');

for (const name of ['default(nuscene).json', 'av2.json', 'kitti.json', 'default.json', 'default_legacy.json', 'guideline_3d_cuboid_v1.json']) {
  const a = fs.readFileSync(path.join(root, 'rules', name), 'utf8');
  const b = fs.readFileSync(path.join(__dirname, 'rules', name), 'utf8');
  assert.strictEqual(a, b, `extension/rules/${name} lệch so với rules/${name} (chạy scripts/sync_rules.py)`);
  assert.deepStrictEqual(QC.validateProfile(JSON.parse(a)), [], `Profile ${name} không hợp lệ`);
}

const fx = JSON.parse(fs.readFileSync(path.join(root, 'tests', 'parity_fixture.json'), 'utf8'));
const rulesJson = fs.readFileSync(path.join(root, 'rules', `${fx.profile}.json`), 'utf8');
const R = QC.makeRules(JSON.parse(rulesJson));
const boxes = QC.loadAnnotations(fx.annotations, fx.labels, fx.stop_frame);
const got = QC.runChecks(boxes, R, null, fx.annotations, fx.labels).map((i) => [i.type, i.shape_id, i.frame]);
const norm = (a) => a.map((x) => x.join('|')).sort();
const e = norm(fx.expected), g = norm(got);
console.log(`Python: ${e.length} lỗi, JS: ${g.length} lỗi`);
assert.deepStrictEqual(g, e);

// PCD
const n = 4, head = `# .PCD v0.7\nVERSION 0.7\nFIELDS x y z intensity\nSIZE 4 4 4 4\nTYPE F F F F\nCOUNT 1 1 1 1\nWIDTH ${n}\nHEIGHT 1\nVIEWPOINT 0 0 0 1 0 0 0\nPOINTS ${n}\nDATA binary\n`;
const body = new Float32Array([1, 2, 3, 9, 4, 5, 6, 9, 7, 8, 9, 9, 1, 1, 1, 9]);
const buf = Buffer.concat([Buffer.from(head, 'latin1'), Buffer.from(body.buffer)]);
const pts = QC.parsePcd(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
assert.deepStrictEqual(Array.from(pts), [1, 2, 3, 4, 5, 6, 7, 8, 9, 1, 1, 1]);
console.log('OK: JS khớp 100% Python (kể cả guideline_3d_cuboid_v1) và đọc PCD đúng');

// Profile cũ dùng mặc định mới. Điểm thân vật dưới box không che mất mốc nền quanh box.
const legacy = JSON.parse(fs.readFileSync(path.join(root, 'rules', 'guideline_3d_cuboid_v1.json'), 'utf8'));
delete legacy.floating;
const floor = [-2, -1, 0, 1, 2].flatMap((x) => [[x, -1, 0], [x, 1, 0]]);
const object = Array.from({ length: 30 }, (_, i) => [i / 20 - 0.75, 0, 0.7]);
const rows = floor.concat(object);
const asciiPcd = new TextEncoder().encode([
  'FIELDS intensity z x y', 'SIZE 4 4 4 4', 'TYPE F F F F',
  `POINTS ${rows.length}`, 'DATA ascii',
  ...rows.map(([x, y, z]) => `1 ${z} ${x} ${y}`),
].join('\r\n')).buffer;
const cloud = QC.parsePcd(asciiPcd);
const elevated = { id: 51, frame: 0, label: 'Car', center: [0, 0, 1.5], rot: [0, 0, 0], size: [4.5, 1.9, 1.5] };
const grounded = { ...elevated, id: 52, frame: 1, center: [0, 0, 0.75] };
const missing = { ...elevated, id: 53, frame: 2 };
const sparse = { ...elevated, id: 54, frame: 3 };
const pointClouds = { 0: cloud, 1: cloud, 3: cloud.subarray(0, 12) };
const floating = {};
const warnings = QC.runChecks([elevated, grounded, missing, sparse], QC.makeRules(legacy), pointClouds, null, null, { floating })
  .filter((i) => i.type === 'floating_box');
assert.deepStrictEqual(warnings.map((i) => [i.shape_id, i.details.gap_m]), [[51, 0.75]]);
assert.deepStrictEqual(floating, {
  enabled: true, total: 4, checked: 2, missingPcd: 1,
  sunken: { enabled: false, total: 0, checked: 0, missingPcd: 0 },
});
assert.equal(QC.checkFloating([elevated], pointClouds, QC.makeRules({ ...legacy, floating: { enabled: false } })).length, 0);
const sunkenBox = { ...grounded, id: 55, frame: 0, center: [0, 0, 0.3] };
const sunkenIssues = QC.runChecks(
  [sunkenBox, grounded],
  QC.makeRules({ ...legacy, floating: { enabled: false }, sunken: { enabled: true, min_depth_m: 0.2, min_corners: 3 } }),
  pointClouds,
).filter((i) => i.type === 'sunken_box');
assert.deepStrictEqual(sunkenIssues.map((i) => [i.shape_id, i.details.max_penetration_m, i.details.sunken_corners]), [[55, 0.45, 4]]);
console.log('OK: box lơ lửng & box lún với profile cũ, PCD ASCII, thiếu frame và tắt kiểm tra');

const savedTrack = { ...grounded, frame: 140, track_id: 26185, interpolated: true };
const current = QC.withLiveFrame([savedTrack], {
  ok: true,
  frame: 140,
  cuboids: [{
    clientId: 8, serverId: 26185, objectType: 'track', label: 'Car', keyframe: false,
    points: [0, 0, 1.5, 0, 0, 0, 4.5, 1.9, 1.5],
  }],
});
const clutter = floor.map(([x, y]) => [x, y, 0.65]);
const mixed = new Float32Array([...rows, ...clutter].flat());
const selected = { selectedClientId: 8 };
const liveWarnings = QC.runChecks([savedTrack], QC.makeRules(legacy), { 140: mixed }, null, null, {
  floating: selected, floatingBoxes: current,
}).filter((i) => i.type === 'floating_box');
assert.equal(savedTrack.center[2], 0.75);
assert.equal(current.length, 1);
assert.equal(current[0].interpolated, false);
assert.deepStrictEqual(liveWarnings.map((i) => [i.frame, i.track_id, i.details.client_id, i.details.gap_m]), [[140, 26185, 8, 0.75]]);
assert.equal(selected.selected.gap, 0.75);
// Hỗ trợ bắt box lơ lửng chưa Save ở frame khác (byFrame)
const multiLive = QC.withLiveFrame([savedTrack], {
  ok: true,
  frame: 141,
  cuboids: [],
  byFrame: {
    140: [{
      clientId: 8, serverId: 26185, objectType: 'track', label: 'Car', keyframe: true,
      points: [0, 0, 1.5, 0, 0, 0, 4.5, 1.9, 1.5],
    }],
  },
});
const multiWarnings = QC.runChecks([savedTrack], QC.makeRules(legacy), { 140: mixed }, null, null, {
  floatingBoxes: multiLive,
}).filter((i) => i.type === 'floating_box');
assert.deepStrictEqual(multiWarnings.map((i) => [i.frame, i.track_id, i.details.gap_m]), [[140, 26185, 0.75]]);
console.log('OK: đổi box trên canvas ở frame nội suy / chưa Save ở frame khác và tìm mốc nền trong PCD lẫn điểm cao');
