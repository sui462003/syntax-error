// Unit test & Python<->JS parity cho xác minh Cam 2D (qc_vision2d_core.js) và sinh Profile AI (qc_guideline_ai.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const QC = require('./qc_core.js');
const V2D = require('./qc_vision2d_core.js');
const AI = require('./qc_guideline_ai.js');

const ROOT = path.resolve(__dirname, '..');

test('camera2dSettings mặc định tắt trên mọi profile built-in và validateProfile kiểm tra đúng', () => {
  for (const name of ['default(nuscene)', 'av2', 'kitti', 'guideline_3d_cuboid_v1', 'default', 'default_legacy']) {
    const prof = require(`./rules/${name}.json`);
    assert.deepEqual(QC.validateProfile(prof), []);
    assert.equal(QC.camera2dSettings(prof).enabled, false, `${name} phải mặc định tắt camera_2d_verify`);
  }
  const bad = JSON.parse(JSON.stringify(require('./rules/default(nuscene).json')));
  bad.camera_2d_verify = { enabled: 'yes', min_conf: 5, min_iou_2d: -1 };
  assert.ok(QC.validateProfile(bad).length >= 3);
});

test('Parity 1-1 Python <-> JS cho projectCuboidToCameras, decodeYoloOutput và matchProjection', () => {
  const calib = {
    cameras: {
      CAM_FRONT: {
        width: 1600,
        height: 900,
        intrinsic: [[1266.4, 0, 816.2], [0, 1266.4, 491.5], [0, 0, 1]],
        extrinsic: [
          [0, -1, 0, 0.1],
          [0, 0, -1, -0.2],
          [1, 0, 0, -0.5],
          [0, 0, 0, 1],
        ],
      },
    },
  };
  const box = { id: 1, frame: 0, label: 'car', center: [22.5, -1.2, -0.8], rot: [0.02, -0.01, 0.35], size: [4.6, 1.95, 1.55] };

  // Chạy Python tham chiếu
  const pyOut = JSON.parse(execFileSync('python', ['-c', `
import json, numpy as np
from qccuboid.geometry import Cuboid
from qccuboid.vision2d import project_cuboid_to_cameras, decode_yolo_output, match_projection, compatible_coco_ids

calib = ${JSON.stringify(calib)}
b = Cuboid(id=1, frame=0, label='car', center=np.array([22.5, -1.2, -0.8]), rot=np.array([0.02, -0.01, 0.35]), size=np.array([4.6, 1.95, 1.55]))
projs = project_cuboid_to_cameras(b, calib, min_box_px=14)
raw = np.zeros((1, 84, 8400), dtype=np.float32)
raw[0, 0, 10] = 355.0; raw[0, 1, 10] = 345.0; raw[0, 2, 10] = 85.0; raw[0, 3, 10] = 48.0; raw[0, 6, 10] = 0.84
raw[0, 0, 11] = 356.0; raw[0, 1, 11] = 345.0; raw[0, 2, 11] = 84.0; raw[0, 3, 11] = 47.0; raw[0, 6, 11] = 0.62
dets = decode_yolo_output(raw, 1600, 900, 0.4, 0, 140, min_conf=0.3, nms_iou=0.45)
matched = match_projection(projs[0], dets, compatible_coco_ids('car', True), 0.3, 0.25)
print(json.dumps({'projs': projs, 'dets': dets, 'matched': matched}))
`], { cwd: ROOT, encoding: 'utf8' }));

  const jsProjs = V2D.projectCuboidToCameras(box, calib, 14);
  assert.equal(jsProjs.length, pyOut.projs.length);
  assert.equal(jsProjs[0].camera, pyOut.projs[0].camera);
  assert.deepEqual(jsProjs[0].bbox, pyOut.projs[0].bbox);

  const raw = new Float32Array(84 * 8400);
  const set = (r, a, v) => { raw[r * 8400 + a] = v; };
  set(0, 10, 355); set(1, 10, 345); set(2, 10, 85); set(3, 10, 48); set(6, 10, 0.84);
  set(0, 11, 356); set(1, 11, 345); set(2, 11, 84); set(3, 11, 47); set(6, 11, 0.62);
  const jsDets = V2D.decodeYoloOutput(raw, [1, 84, 8400], 1600, 900, 0.4, 0, 140, 0.3, 0.45);
  assert.equal(jsDets.length, pyOut.dets.length);
  assert.equal(jsDets[0].cls_id, pyOut.dets[0].cls_id);
  assert.equal(jsDets[0].cls_name, pyOut.dets[0].cls_name);
  assert.ok(Math.abs(jsDets[0].conf - pyOut.dets[0].conf) < 1e-4);
  for (let i = 0; i < 4; i++) {
    assert.ok(Math.abs(jsDets[0].bbox[i] - pyOut.dets[0].bbox[i]) <= 0.15);
  }

  const jsMatched = V2D.matchProjection(jsProjs[0], jsDets, V2D.compatibleCocoIds('car', true), 0.3, 0.25);
  assert.equal(jsMatched.camera, pyOut.matched.camera);
  assert.equal(jsMatched.coco_class, pyOut.matched.coco_class);
  assert.ok(Math.abs(jsMatched.iou_2d - pyOut.matched.iou_2d) <= 0.005);
});

test('Guideline AI: bóc bảng XML .docx thành Markdown và sinh Copy-Prompt', () => {
  const sampleXml = `
    <w:document><w:body>
      <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Bảng kích thước 3D</w:t></w:r></w:p>
      <w:tbl>
        <w:tr><w:tc><w:p><w:r><w:t>Class</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Length (m)</w:t></w:r></w:p></w:tc></w:tr>
        <w:tr><w:tc><w:p><w:r><w:t>Car</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>3.5 - 5.5</w:t></w:r></w:p></w:tc></w:tr>
      </w:tbl>
    </w:body></w:document>`;
  const md = AI.extractDocxXmlToMarkdown(sampleXml);
  assert.match(md, /## Bảng kích thước 3D/);
  assert.match(md, /\| Class \| Length \(m\) \|/);
  assert.match(md, /\| Car \| 3\.5 - 5\.5 \|/);

  const promptText = AI.buildCopyPrompt({ name: 'guide.docx', isPdf: false, text: md });
  assert.match(promptText, /3\.5 - 5\.5/);
  const promptPdf = AI.buildCopyPrompt({ name: 'guide.pdf', isPdf: true, text: '' });
  assert.match(promptPdf, /guide\.pdf/);
});

test('Guideline AI: normalizeAiOutput chuẩn hóa JSON từ AI thành profile hợp lệ 100% với camera_2d_verify tắt', () => {
  const aiReply = '```json\n' + JSON.stringify({
    profile: 'Waymo Urban V2',
    description: 'Bộ luật trích từ Waymo Urban Guideline V2',
    dt_seconds: 0.1,
    groups: [
      { id: 'Vehicle', label: 'Vehicle', max_range_m: 75, size_tolerance: 5 },
      { id: 'VRU', label: 'VRU', max_range_m: 50, size_tolerance: 0.1 },
    ],
    classes: [
      {
        id: 'Car', aliases: ['sedan', 'suv'], group: 'Vehicle', is_vehicle: true, axis_free: false,
        length_min: 3.4, length_max: 5.6, width_min: 1.5, width_max: 2.3, height_min: 1.2, height_max: 2.1,
        min_points: 8, max_speed_mps: 40,
      },
      {
        id: 'Pedestrian', group: 'VRU', is_vehicle: false,
        length_min: 0.3, length_max: 1.2, width_min: 0.3, width_max: 1.2, height_min: 1.0, height_max: 2.1,
      },
    ],
    extractions: [
      { field: 'groups.vehicle.max_range_m', value: '75m', status: 'from_doc', quote: 'Annotate vehicles up to 75m' },
      { field: 'classes.car.min_points', value: '8', status: 'default', quote: 'Không nêu trong tài liệu' },
    ],
    assumptions: ['min_points ước lượng mặc định.'],
  }) + '\n```';

  const { profile, extractions, errors } = AI.normalizeAiOutput(aiReply, 'waymo.pdf');
  assert.deepEqual(errors, []);
  assert.equal(profile.profile, 'waymo_urban_v2');
  assert.equal(profile.groups.vehicle.size_tolerance, 0.05);
  assert.equal(profile.camera_2d_verify.enabled, false);
  assert.equal(Object.keys(profile.classes).length, 2);
  assert.equal(extractions.length, 2);
});
