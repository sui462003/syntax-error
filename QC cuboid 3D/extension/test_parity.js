// node extension/test_parity.js -> so khớp kết quả JS với Python trên cùng dữ liệu + mọi profile
const fs = require('fs'), path = require('path'), assert = require('assert');
const QC = require('./qc_core.js');
const root = path.join(__dirname, '..');

for (const name of ['default.json', 'guideline_3d_cuboid_v1.json']) {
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
