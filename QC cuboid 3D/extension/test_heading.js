const assert = require('node:assert/strict');
const { test } = require('node:test');
const QC = require('./qc_core.js');
const profile = require('./rules/guideline_3d_cuboid_v1.json');

const box = (frame, x, y, yaw) => ({
  id: frame + 1, track_id: 1, frame, label: 'car',
  center: [x, y, 0], rot: [0, 0, yaw], size: [4.5, 1.9, 1.5],
});

function check(boxes, { referenceFrame = 'lidar', poses, annotations } = {}) {
  const rules = QC.makeRules({ ...profile, heading: { ...profile.heading, reference_frame: referenceFrame } });
  return QC.checkTrackHeading(boxes, rules, annotations, poses);
}

test('marks the middle keyframe of a local flip even if the vehicle is parked', () => {
  const boxes = [box(0, 10, 0, 0), box(1, 10, 0, Math.PI), box(2, 10, 0, 0)];
  assert.deepEqual(check(boxes).map(({ frame, details }) => [frame, details.kind]), [[1, 'flip']]);
});

test('uses the shortest angle around 180 degrees and avoids distant or outside keyframes', () => {
  const aroundPi = [Math.PI - 0.02, -Math.PI + 0.02, Math.PI - 0.02];
  assert.deepEqual(check(aroundPi.map((yaw, frame) => box(frame, 0, 0, yaw))), []);
  assert.deepEqual(check([box(0, 0, 0, 0), box(6, 0, 0, Math.PI), box(7, 0, 0, 0)]), []);
  assert.deepEqual(check([box(0, 0, 0, 0), box(2, 0, 0, Math.PI), box(3, 0, 0, 0)], {
    annotations: { tracks: [{ id: 1, shapes: [{ frame: 1, outside: true }] }] },
  }), []);
});

test('only raises a motion warning from sustained evidence in fixed coordinates', () => {
  const boxes = [0, 1, 2].map((frame) => box(frame, -2 * frame, 0, 0));
  assert.deepEqual(check(boxes), []);
  assert.deepEqual(check(boxes.slice(0, 2), { referenceFrame: 'fixed' }), []);
  assert.deepEqual(
    check(boxes, { referenceFrame: 'fixed' }).map(({ frame, severity, details }) => [frame, severity, details.kind]),
    [[0, 'medium', 'velocity'], [1, 'medium', 'velocity'], [2, 'medium', 'velocity']],
  );
});

test('compensates rotation and translation without treating a parked car as reversing', () => {
  const frames = [0, 1, 2, 3].map((frame) => ({
    frame, time_s: 100 + 0.5 * frame, scene: 'scene-a',
    translation: [2 * frame, 0, 0],
    rotation: [Math.cos(frame * 0.1), 0, 0, Math.sin(frame * 0.1)],
  }));
  const poses = QC.parseFramePoses({ frames });
  const toSensor = (moving) => frames.map(({ frame, translation }) => {
    const x = 20 - (moving ? frame * 2 : 0) - translation[0];
    const y = 5;
    const angle = frame * 0.2;
    return box(frame, x * Math.cos(angle) + y * Math.sin(angle), y * Math.cos(angle) - x * Math.sin(angle), -angle);
  });
  assert.deepEqual(check(toSensor(false), { poses }), []);
  assert.deepEqual(check(toSensor(true), { poses }).map(({ frame }) => frame), [0, 1, 2, 3]);
  assert.deepEqual(check(toSensor(true), {
    poses: QC.parseFramePoses({ frames: frames.map((pose) => ({ ...pose, scene: pose.frame < 2 ? 'a' : 'b' })) }),
  }), []);
});

test('rejects duplicate frame IDs and invalid pose rotations', () => {
  const pose = { frame: 0, time_s: 0, translation: [0, 0, 0], rotation: [1, 0, 0, 0] };
  assert.throws(() => QC.parseFramePoses({ frames: [pose, pose] }), /trùng/i);
  assert.throws(() => QC.parseFramePoses({ frames: [{ ...pose, rotation: [0, 0, 0, 0] }] }), /rotation/i);
});

test('uses timestamps from the pose file to estimate speed', () => {
  const boxes = [0, 1, 2].map((frame) => box(frame, -0.6 * frame, 0, 0));
  assert.equal(check(boxes, { referenceFrame: 'fixed' }).length, 3);
  const poses = QC.parseFramePoses({
    frames: boxes.map(({ frame }) => ({ frame, time_s: 0.8 * frame, translation: [0, 0, 0], rotation: [1, 0, 0, 0] })),
  });
  assert.deepEqual(check(boxes, { poses }), []);
});
