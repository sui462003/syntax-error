// Lõi QC cuboid 3D (JS) - port chuẩn 1-1 của qccuboid/*.py. Dùng trong trình duyệt và Node.
// Quy ước points CVAT: [0:3] tâm (x,y,z), [3:6] xoay (rx,ry,rz=yaw), [6:9] kích thước (dx,dy,dz).
(function (root) {
  const wrap = (a) => ((((a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  const deg = (r) => (r * 180) / Math.PI;
  const normName = (s) => (s || '').trim().toLowerCase().replace(/[ -]/g, '_');
  const DEFAULT_FLOATING_GAP_M = 0.35;
  const DEFAULT_TILT_WARNING_DEG = 10;
  const DEFAULT_TILT_HIGH_DEG = 25;
  const TILT_ANGLE_EPSILON_DEG = 1e-6;
  const GROUND_CELL_M = 0.5;
  const GROUND_RESIDUAL_M = 0.1;
  const MAX_GROUND_SLOPE = 0.6;

  const ISSUE_META = {
    few_points: { label: 'Ít điểm LiDAR', color: '#e11d48', hint: 'Kiểm tra lại xem vật có tồn tại / có bị lệch hộp khỏi đám mây điểm hoặc cần bật occluded không.' },
    floating_box: { label: 'Box lơ lửng', color: '#0891b2', hint: 'Mở Side hoặc Front view để kiểm tra khoảng hở giữa đáy box và mặt đất.' },
    tilted_box: { label: 'Box nghiêng', color: '#7c3aed', hint: 'So sánh trục đứng của box với pháp tuyến mặt đường LiDAR cục bộ; xem lại roll/pitch trong các màn hình 3D.' },
    bad_size: { label: 'Kích thước phi lý', color: '#ea580c', hint: 'Mở Top / Side / Front view chỉnh lại L × W × H cho khớp điểm và bảng tham chiếu.' },
    overlap: { label: 'Chồng nhau', color: '#9333ea', hint: 'Kiểm tra có vẽ trùng 2 box cho cùng vật thể hoặc gộp sai Pedestrian/Two_wheels không.' },
    heading: { label: 'Sai hướng / Yaw', color: '#dc2626', hint: 'Xem mũi tên hướng box và các keyframe bên cạnh. Dùng ảnh camera để phân biệt xe chạy lùi với box bị quay ngược.' },
    taxonomy: { label: 'Sai class', color: '#b91c1c', hint: 'Đổi nhãn về đúng 8 class chuẩn của guideline.' },
    out_of_range: { label: 'Ngoài phạm vi', color: '#0284c7', hint: 'Vật vượt khoảng cách quy định (Vehicle ≤50m, VRU ≤40m, Barrier ≤30m): cân nhắc switch outside.' },
    size_consistency: { label: 'Lệch kích thước track', color: '#d97706', hint: 'Khóa kích thước theo keyframe dày điểm nhất của track (sai lệch tối đa ±5%).' },
    trajectory: { label: 'Nhảy quỹ đạo', color: '#c026d3', hint: 'Vật di chuyển quá nhanh giữa 2 frame: kiểm tra nhầm track ID hoặc lệch tâm box.' },
    attributes: { label: 'Thuộc tính / Track ID', color: '#0d9488', hint: 'Không bật occluded + outside cùng lúc; bị che >6 frame cần kết thúc track và không tái sử dụng track_id.' },
  };

  // ---------------- tải annotation (kèm nội suy track như CVAT)
  function fromPoints(p, o) {
    return Object.assign(
      { center: p.slice(0, 3), rot: p.slice(3, 6), size: p.slice(6, 9), interpolated: false, occluded: false, track_id: null },
      o,
    );
  }
  const yawOf = (b) => b.rot[2];

  function loadAnnotations(ann, labels, stopFrame) {
    labels = labels || {};
    const name = (id) => labels[id] || labels[String(id)] || `label_${id}`;
    const out = [];
    for (const s of ann.shapes || []) {
      if (s.type !== 'cuboid' || s.outside) continue;
      out.push(fromPoints(s.points, { id: s.id, frame: s.frame, occluded: !!s.occluded, label: name(s.label_id) }));
    }
    for (const t of ann.tracks || []) {
      const ks = (t.shapes || []).filter((s) => (s.type || 'cuboid') === 'cuboid').sort((a, b) => a.frame - b.frame);
      ks.forEach((s, i) => {
        if (s.outside) return;
        const cur = fromPoints(s.points, { id: s.id, frame: s.frame, occluded: !!s.occluded, label: name(t.label_id), track_id: t.id });
        out.push(cur);
        const nxt = ks[i + 1];
        const end = nxt ? nxt.frame : stopFrame != null ? stopFrame + 1 : s.frame + 1;
        const nx = nxt && !nxt.outside ? nxt.points : null;
        for (let f = s.frame + 1; f < end; f++) {
          const c = Object.assign({}, cur, { frame: f, interpolated: true });
          if (nx) {
            const k = (f - s.frame) / (nxt.frame - s.frame);
            const mix = (a, b) => a.map((v, j) => v + (b[j] - v) * k);
            c.center = mix(cur.center, nx.slice(0, 3));
            c.rot = mix(cur.rot, nx.slice(3, 6));
            c.size = mix(cur.size, nx.slice(6, 9));
          }
          out.push(c);
        }
      });
    }
    return out;
  }

  // Phép kiểm lơ lửng dùng tọa độ mà annotator đang thấy trên frame hiện tại (và các frame chưa Save nếu có).
  function withLiveFrame(boxes, snapshot) {
    if (!snapshot?.ok) return boxes;
    const frameEntries = snapshot.byFrame && typeof snapshot.byFrame === 'object'
      ? Object.entries(snapshot.byFrame).map(([f, list]) => [Number(f), list])
      : Array.isArray(snapshot.cuboids) ? [[snapshot.frame, snapshot.cuboids]] : [];
    if (!frameEntries.length) return boxes;

    const frameSet = new Set(frameEntries.map(([f]) => f));
    const saved = new Map();
    for (const box of boxes) {
      if (!frameSet.has(box.frame)) continue;
      const id = box.track_id == null ? `${box.frame}:shape:${box.id}` : `${box.frame}:track:${box.track_id}`;
      saved.set(id, box);
    }
    const replaced = new Set(), live = [];
    for (const [frameNum, list] of frameEntries) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (!Number.isInteger(item.clientId) || !['shape', 'track'].includes(item.objectType) ||
            !Array.isArray(item.points) || item.points.length !== 9 || !item.points.every(Number.isFinite)) continue;
        const old = saved.get(`${frameNum}:${item.objectType}:${item.serverId}`);
        if (old) replaced.add(old);
        if (item.outside) continue;
        const changed = old
          ? [...old.center, ...old.rot, ...old.size].some((v, i) => Math.abs(v - item.points[i]) > 1e-6)
          : item.serverId == null;
        live.push(fromPoints(item.points, {
          id: old?.id ?? (item.objectType === 'shape' ? item.serverId : null) ?? -1 - item.clientId,
          frame: frameNum,
          label: item.label || old?.label || 'Cuboid',
          track_id: item.objectType === 'track' ? item.serverId : null,
          occluded: item.occluded,
          interpolated: item.objectType === 'track' && !item.keyframe && !changed,
          client_id: item.clientId,
        }));
      }
    }
    return boxes.filter((box) => !replaced.has(box)).concat(live);
  }

  // ---------------- hình học
  function bevCorners(b) {
    const hx = b.size[0] / 2, hy = b.size[1] / 2, c = Math.cos(yawOf(b)), s = Math.sin(yawOf(b));
    return [[hx, hy], [-hx, hy], [-hx, -hy], [hx, -hy]].map(([x, y]) => [c * x - s * y + b.center[0], s * x + c * y + b.center[1]]);
  }
  function area(p) {
    let a = 0;
    for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; }
    return Math.abs(a) / 2;
  }
  function clip(subject, cp) {
    let out = subject;
    for (let i = 0; i < cp.length && out.length; i++) {
      const a = cp[i], b = cp[(i + 1) % cp.length], inp = out;
      out = [];
      const inside = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= -1e-12;
      const inter = (p, q) => {
        const den = (p[0] - q[0]) * (a[1] - b[1]) - (p[1] - q[1]) * (a[0] - b[0]);
        if (Math.abs(den) < 1e-15) return q;
        const t = ((p[0] - a[0]) * (a[1] - b[1]) - (p[1] - a[1]) * (a[0] - b[0])) / den;
        return [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])];
      };
      let s = inp[inp.length - 1];
      for (const e of inp) {
        if (inside(e)) { if (!inside(s)) out.push(inter(s, e)); out.push(e); }
        else if (inside(s)) out.push(inter(s, e));
        s = e;
      }
    }
    return out;
  }
  const vol = (b) => Math.abs(b.size[0] * b.size[1] * b.size[2]);
  function iou3d(a, b) {
    const ra = 0.5 * Math.hypot(a.size[0], a.size[1]), rb = 0.5 * Math.hypot(b.size[0], b.size[1]);
    if (Math.hypot(a.center[0] - b.center[0], a.center[1] - b.center[1]) > ra + rb) return 0;
    const z = Math.min(a.center[2] + a.size[2] / 2, b.center[2] + b.size[2] / 2) - Math.max(a.center[2] - a.size[2] / 2, b.center[2] - b.size[2] / 2);
    if (z <= 0) return 0;
    const inter = area(clip(bevCorners(a), bevCorners(b))) * z;
    const u = vol(a) + vol(b) - inter;
    return inter > 0 && u > 0 ? inter / u : 0;
  }
  function pointsInBox(pts, b) {
    const c = Math.cos(yawOf(b)), s = Math.sin(yawOf(b)), hx = b.size[0] / 2, hy = b.size[1] / 2, hz = b.size[2] / 2;
    let n = 0;
    for (let i = 0; i < pts.length; i += 3) {
      const dx = pts[i] - b.center[0], dy = pts[i + 1] - b.center[1], dz = pts[i + 2] - b.center[2];
      if (Math.abs(c * dx + s * dy) <= hx && Math.abs(-s * dx + c * dy) <= hy && Math.abs(dz) <= hz) n++;
    }
    return n;
  }

  // ---------------- luật & kiểm tra hợp lệ profile
  function validateProfile(d) {
    const e = [];
    if (!d || typeof d !== 'object') return ['Profile phải là object JSON'];
    if (!d.profile) e.push("Thiếu 'profile' (tên profile)");
    if (!d.classes || typeof d.classes !== 'object' || !Object.keys(d.classes).length) e.push("Thiếu 'classes'");
    else {
      for (const [k, c] of Object.entries(d.classes)) {
        for (const dim of ['length', 'width', 'height']) {
          const r = c.size && c.size[dim];
          if (!(Array.isArray(r) && r.length === 2 && Number.isFinite(r[0]) && Number.isFinite(r[1]) && r[0] <= r[1])) {
            e.push(`classes.${k}.size.${dim} phải là [min, max] với min ≤ max`);
          }
        }
        if (c.group && !(d.groups && d.groups[c.group])) e.push(`classes.${k}.group '${c.group}' không có trong 'groups'`);
      }
    }
    for (const sec of ['size', 'points', 'overlap', 'heading']) if (!d[sec]) e.push(`Thiếu mục '${sec}'`);
    if (d.heading && d.heading.front_axis && !['+x', '-x', '+y', '-y'].includes(d.heading.front_axis)) e.push('heading.front_axis phải là +x, -x, +y hoặc -y');
    if (d.heading?.reference_frame != null && !['lidar', 'fixed'].includes(d.heading.reference_frame)) {
      e.push('heading.reference_frame phải là lidar hoặc fixed');
    }
    if (d.dt_seconds != null && !(d.dt_seconds > 0)) e.push('dt_seconds phải > 0');
    if ('floating' in d) {
      const f = d.floating;
      if (!f || typeof f !== 'object' || Array.isArray(f)) {
        e.push('floating phải là object JSON');
      } else {
        if ('enabled' in f && typeof f.enabled !== 'boolean') e.push('floating.enabled phải là true hoặc false');
        if ('max_gap_m' in f && (!Number.isFinite(f.max_gap_m) || f.max_gap_m < 0)) {
          e.push('Khoảng hở tối đa phải là số không âm');
        }
      }
    }
    if ('tilt' in d) {
      const t = d.tilt;
      if (!t || typeof t !== 'object' || Array.isArray(t)) {
        e.push('tilt phải là object JSON');
      } else {
        if ('enabled' in t && typeof t.enabled !== 'boolean') e.push('tilt.enabled phải là true hoặc false');
        const warning = Object.prototype.hasOwnProperty.call(t, 'warning_deg') ? t.warning_deg : DEFAULT_TILT_WARNING_DEG;
        const high = Object.prototype.hasOwnProperty.call(t, 'high_deg') ? t.high_deg : DEFAULT_TILT_HIGH_DEG;
        if (!Number.isFinite(warning) || !Number.isFinite(high) || warning < 0 || high > 180 || warning >= high) {
          e.push('tilt.warning_deg và tilt.high_deg phải thỏa 0 ≤ warning < high ≤ 180');
        }
      }
    }
    return e;
  }

  function makeRules(data) {
    const alias = {};
    for (const [k, c] of Object.entries(data.classes || {})) {
      alias[normName(k)] = k;
      (c.aliases || []).forEach((a) => (alias[normName(a)] = k));
    }
    const canonical = (label) => {
      const n = normName(label);
      for (const c of [n, n.split('.').pop(), n.split('/').pop()]) if (alias[c]) return alias[c];
      return null;
    };
    const cls = (l) => { const k = canonical(l); return k ? data.classes[k] : null; };
    const groupCfg = (l) => { const c = cls(l); return c && c.group && data.groups && data.groups[c.group] ? data.groups[c.group] : {}; };
    return { data, canonical, cls, groupCfg, isVehicle: (l) => !!(cls(l) && cls(l).is_vehicle) };
  }

  const issue = (type, severity, b, message, extra) =>
    Object.assign({ type, severity, frame: b.frame, shape_id: b.id, track_id: b.track_id ?? null, label: b.label, message, other_id: null, details: {}, fix: null }, extra || {});
  const key = (i) => `${i.shape_id}|${i.frame}`;
  const lengthWidth = (b, fa, axisFree) =>
    axisFree ? [Math.max(b.size[0], b.size[1]), Math.min(b.size[0], b.size[1])] : fa[1] === 'x' ? [b.size[0], b.size[1]] : [b.size[1], b.size[0]];

  // 0. taxonomy
  function checkTaxonomy(boxes, R) {
    const cfg = R.data.taxonomy || {};
    if (!cfg.enabled) return [];
    const out = [];
    for (const b of boxes) {
      if (R.canonical(b.label) == null) {
        out.push(issue('taxonomy', 'high', b, `Class '${b.label}' không nằm trong danh sách class của guideline`));
      }
    }
    return out;
  }

  // 1. ít điểm
  function checkPoints(boxes, pbf, R) {
    const cfg = R.data.points;
    if (cfg.enabled === false || !pbf) return [];
    const skipOcc = !!cfg.skip_occluded;
    const out = [];
    for (const b of boxes) {
      if (skipOcc && b.occluded) continue;
      const pts = pbf[b.frame], cls = R.cls(b.label);
      if (!pts || !cls) continue;
      const d = Math.hypot(b.center[0], b.center[1]);
      const need = Math.max(cfg.min_floor || 1, Math.ceil((cls.min_points ?? 5) * Math.min(1, ((cfg.ref_distance || 20) / Math.max(d, 1e-3)) ** 2)));
      const n = pointsInBox(pts, b);
      if (n < need) {
        let sev = n === 0 ? 'high' : 'medium';
        if (b.occluded && sev === 'high') sev = 'medium';
        const occNote = b.occluded ? ' (đang occluded)' : '';
        out.push(issue('few_points', sev, b, `Chỉ có ${n} điểm LiDAR (cần ≥ ${need} ở khoảng cách ${d.toFixed(1)} m)${occNote}`, { details: { points: n, required: need, distance: +d.toFixed(2) } }));
      }
    }
    return out;
  }

  function floatingSettings(profile) {
    return {
      enabled: profile?.floating?.enabled !== false,
      max_gap_m: profile?.floating?.max_gap_m ?? DEFAULT_FLOATING_GAP_M,
    };
  }

  function tiltSettings(profile) {
    const cfg = profile?.tilt || {};
    return {
      enabled: cfg.enabled !== false,
      warning_deg: Object.prototype.hasOwnProperty.call(cfg, 'warning_deg') ? cfg.warning_deg : DEFAULT_TILT_WARNING_DEG,
      high_deg: Object.prototype.hasOwnProperty.call(cfg, 'high_deg') ? cfg.high_deg : DEFAULT_TILT_HIGH_DEG,
    };
  }

  function fitRoadPlane(points) {
    const n = points.length;
    let mx = 0, my = 0, mz = 0;
    for (const [x, y, z] of points) { mx += x / n; my += y / n; mz += z / n; }
    let xx = 0, yy = 0, xy = 0, xz = 0, yz = 0;
    for (const [x, y, z] of points) {
      const dx = x - mx, dy = y - my, dz = z - mz;
      xx += dx * dx; yy += dy * dy; xy += dx * dy; xz += dx * dz; yz += dy * dz;
    }
    const det = xx * yy - xy * xy;
    if (det <= 1e-6) return null;
    const a = (xz * yy - yz * xy) / det;
    const b = (yz * xx - xz * xy) / det;
    if (Math.hypot(a, b) > MAX_GROUND_SLOPE) return null;
    return { a, b, c: mz - a * mx - b * my };
  }

  const roadZ = (plane, x, y) => plane.a * x + plane.b * y + plane.c;
  const roadResidual = (plane, [x, y, z]) => Math.abs(z - roadZ(plane, x, y));

  function estimateGround(samples, hx, hy) {
    if (samples.length < 8) return null;
    const bins = new Map();
    for (const p of samples) {
      const id = `${Math.floor(p[0] / GROUND_CELL_M)}:${Math.floor(p[1] / GROUND_CELL_M)}`;
      if (!bins.has(id)) bins.set(id, []);
      bins.get(id).push(p);
    }
    // Mỗi ô có một phiếu, dù bên trong có rất nhiều điểm ở một ổ gà.
    const cells = [...bins.values()].map((bin) => {
      bin.sort((a, b) => a[2] - b[2]);
      return bin[Math.floor((bin.length - 1) / 4)];
    });
    const minCells = Math.max(6, Math.ceil(cells.length * 0.55));
    if (cells.length < minCells) return null;

    function support(plane) {
      if (!plane) return null;
      const inliers = [];
      let loss = 0, minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of cells) {
        const error = roadResidual(plane, p);
        if (error > GROUND_RESIDUAL_M) continue;
        inliers.push(p);
        loss += error;
        minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
        minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
      }
      if (inliers.length < minCells || maxX - minX < Math.max(0.5, hx) ||
          maxY - minY < Math.max(0.5, hy)) return null;
      return { plane, inliers, loss };
    }

    // RANSAC với seed cố định để hai lần QC cho cùng kết quả.
    let seed = 0x9e3779b9, best = null;
    function index(n) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return Math.floor(seed * n / 4294967296);
    }
    const n = cells.length;
    for (let attempt = 0; attempt < 96; attempt++) {
      const i = index(n);
      let j = index(n - 1), k = index(n - 2);
      if (j >= i) j++;
      if (k >= Math.min(i, j)) k++;
      if (k >= Math.max(i, j)) k++;
      const candidate = support(fitRoadPlane([cells[i], cells[j], cells[k]]));
      if (!candidate) continue;
      if (!best || candidate.inliers.length > best.inliers.length ||
          (candidate.inliers.length === best.inliers.length && candidate.loss < best.loss)) best = candidate;
      if (best.inliers.length === n) break;
    }
    if (!best) return null;
    const refined = support(fitRoadPlane(best.inliers));
    if (refined && refined.inliers.length >= best.inliers.length) best = refined;
    const cellResiduals = cells.map((p) => roadResidual(best.plane, p));
    const cellInliers = cells.filter((_, i) => cellResiduals[i] <= GROUND_RESIDUAL_M);
    if (!cellInliers.length) return null;
    const residuals = cellResiduals.filter((value) => value <= GROUND_RESIDUAL_M).sort((a, b) => a - b);
    const mid = Math.floor(residuals.length / 2);
    const medianResidualM = residuals.length % 2
      ? residuals[mid]
      : (residuals[mid - 1] + residuals[mid]) / 2;
    const quadrants = new Set(cellInliers.map(([x, y]) => `${x >= 0 ? 1 : 0}:${y >= 0 ? 1 : 0}`)).size;
    let count = 0;
    for (const p of samples) if (roadResidual(best.plane, p) <= GROUND_RESIDUAL_M) count++;
    return count >= 8
      ? {
        ...best.plane, count, cells: cellInliers.length, candidateCells: cells.length,
        inlierRatio: cellInliers.length / cells.length, medianResidualM, quadrantsSupported: quadrants,
      }
      : null;
  }

  function floatingBottomCorners(box, c, s) {
    const [hx, hy, hz] = box.size.map((v) => v / 2);
    const [rx, ry] = box.rot;
    const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
    // CVAT dùng Euler XYZ. Đưa kết quả về hệ ngang theo yaw dùng để fit nền.
    return [-hx, hx].flatMap((x) => [-hy, hy].map((y) => {
      const vx = c * x - s * y, vy = s * x + c * y;
      const wx = cy * vx - sy * hz, wz = -sy * vx - cy * hz;
      const wy = cx * vy - sx * wz;
      return [c * wx + s * wy, -s * wx + c * wy, box.center[2] + sx * vy + cx * wz];
    }));
  }

  function floatingBoxCorners(box, c, s) {
    const [hx, hy, hz] = box.size.map((v) => v / 2);
    const [rx, ry] = box.rot;
    const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
    return [-hx, hx].flatMap((x) => [-hy, hy].flatMap((y) => [-hz, hz].map((z) => {
      const vx = c * x - s * y, vy = s * x + c * y;
      const wx = cy * vx + sy * z, wz = -sy * vx + cy * z;
      const wy = cx * vy - sx * wz;
      return [c * wx + s * wy, -s * wx + c * wy, box.center[2] + sx * vy + cx * wz];
    })));
  }

  function boxUpVector(box, c, s) {
    const [rx, ry] = box.rot;
    const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
    // Apply the same CVAT Euler transform as floatingBottomCorners to local +Z.
    const wx = sy, wzAfterY = cy;
    const wy = -sx * wzAfterY, wz = cx * wzAfterY;
    const up = [c * wx + s * wy, -s * wx + c * wy, wz];
    const norm = Math.hypot(...up);
    return norm > 1e-12 && up.every(Number.isFinite) ? up.map((v) => v / norm) : null;
  }

  function yawLocalToWorld(vector, c, s) {
    return [c * vector[0] - s * vector[1], s * vector[0] + c * vector[1], vector[2]];
  }

  function projectedTiltDeg(boxUp, groundNormal, horizontalAxis) {
    if (Math.hypot(boxUp[horizontalAxis], boxUp[2]) <= 1e-12 ||
        Math.hypot(groundNormal[horizontalAxis], groundNormal[2]) <= 1e-12) return null;
    const boxAngle = Math.atan2(boxUp[horizontalAxis], boxUp[2]);
    const groundAngle = Math.atan2(groundNormal[horizontalAxis], groundNormal[2]);
    const delta = boxAngle - groundAngle;
    return Math.abs(deg(Math.atan2(Math.sin(delta), Math.cos(delta))));
  }

  function formatProjectedTilt(angle) {
    return angle == null ? 'không xác định' : `${angle.toFixed(1)}°`;
  }

  function measureFloating(b, pts, maxGap, frameBoxes) {
    if (pts == null) return { reason: 'missing-pcd' };
    if (!pts.length) return { reason: 'no-ground' };
    if (pts.length < 24) return { reason: 'no-ground' };
    const [cx, cy] = b.center;
    const yaw = yawOf(b);
    if (![...b.center, ...b.rot].every(Number.isFinite) || b.size.some((v) => !Number.isFinite(v) || v <= 0)) {
      return { reason: 'invalid-box' };
    }

    const c = Math.cos(yaw), s = Math.sin(yaw);
    const corners = floatingBottomCorners(b, c, s);
    const allCorners = floatingBoxCorners(b, c, s);
    const hx = Math.max(...allCorners.map((p) => Math.abs(p[0])));
    const hy = Math.max(...allCorners.map((p) => Math.abs(p[1])));
    const outerX = hx + 1.4, outerY = hy + 1.4;
    const minBottom = Math.min(...corners.map((p) => p[2]));
    const maxBottom = Math.max(...corners.map((p) => p[2]));
    const minBoxZ = Math.min(...allCorners.map((p) => p[2]));
    const maxBoxZ = Math.max(...allCorners.map((p) => p[2]));
    const zReach = MAX_GROUND_SLOPE * Math.hypot(outerX, outerY);
    // Use the whole cuboid volume because a near-90° box may meet the road on a side face.
    const lowZ = Math.min(minBottom, minBoxZ) - Math.max(3, maxGap + 1) - zReach;
    const highZ = Math.max(maxBottom, maxBoxZ) + zReach;
    const reachX = Math.abs(c) * outerX + Math.abs(s) * outerY;
    const reachY = Math.abs(s) * outerX + Math.abs(c) * outerY;
    const neighbors = [];
    for (const other of frameBoxes) {
      if (other === b) continue;
      const [x, y, z] = other.center;
      const [hw, hd, hh] = other.size.map((v) => v / 2);
      const radius = Math.hypot(hw, hd);
      if (Math.abs(x - cx) > reachX + radius || Math.abs(y - cy) > reachY + radius ||
          z + hh < lowZ || z - hh > highZ) continue;
      const angle = yawOf(other);
      neighbors.push({ x, y, z, hw, hd, hh, c: Math.cos(angle), s: Math.sin(angle) });
    }
    const around = [], nearby = [], under = [];
    for (let i = 0; i < pts.length; i += 3) {
      const z = pts[i + 2];
      if (!(lowZ <= z && z <= highZ)) continue;
      const dx = pts[i] - cx, dy = pts[i + 1] - cy;
      if (Math.abs(dx) > reachX || Math.abs(dy) > reachY) continue;
      const x = c * dx + s * dy, y = -s * dx + c * dy;
      const ax = Math.abs(x), ay = Math.abs(y);
      if (ax <= outerX && ay <= outerY) {
        // Điểm nằm trong box bên cạnh thuộc vật thể, không dùng để ước lượng nền.
        if (neighbors.some((n) => {
          const ox = pts[i] - n.x, oy = pts[i + 1] - n.y;
          return Math.abs(z - n.z) <= n.hh &&
            Math.abs(n.c * ox + n.s * oy) <= n.hw && Math.abs(-n.s * ox + n.c * oy) <= n.hd;
        })) continue;
        const sample = [x, y, z];
        if (ax <= hx && ay <= hy) {
          if (z <= minBottom + GROUND_RESIDUAL_M) under.push(sample);
        }
        else {
          around.push(sample);
          if (ax <= hx + 0.8 && ay <= hy + 0.8) nearby.push(sample);
        }
      }
    }
    const reference = estimateGround(around, hx, hy) || estimateGround(nearby.concat(under), hx, hy);
    if (!reference) return { reason: 'no-ground' };
    const gaps = corners.map(([x, y, z]) => z - roadZ(reference, x, y));
    const gap = Math.min(...gaps);
    const bottom = corners[gaps.indexOf(gap)][2];
    const groundNorm = Math.hypot(reference.a, reference.b, 1);
    const groundNormal = [-reference.a / groundNorm, -reference.b / groundNorm, 1 / groundNorm];
    const up = boxUpVector(b, c, s);
    if (!up) return { reason: 'invalid-box' };
    const dot = Math.max(-1, Math.min(1, up.reduce((sum, v, i) => sum + v * groundNormal[i], 0)));
    const boxUpWorld = yawLocalToWorld(up, c, s);
    const groundNormalWorld = yawLocalToWorld(groundNormal, c, s);
    return {
      bottom, ground: bottom - gap, gap, gaps, count: reference.count, groundCells: reference.cells,
      candidateCells: reference.candidateCells, inlierRatio: reference.inlierRatio,
      medianResidualM: reference.medianResidualM, quadrantsSupported: reference.quadrantsSupported,
      slopeDeg: deg(Math.atan(Math.hypot(reference.a, reference.b))),
      tiltAngleDeg: deg(Math.acos(dot)), groundNormal,
      tiltSideDeg: projectedTiltDeg(boxUpWorld, groundNormalWorld, 0),
      tiltFrontDeg: projectedTiltDeg(boxUpWorld, groundNormalWorld, 1),
    };
  }

  function hasConfidentGround(measurement) {
    const { groundCells, inlierRatio, medianResidualM, quadrantsSupported, slopeDeg } = measurement;
    if (slopeDeg > 20) {
      return groundCells >= 12 && inlierRatio >= 0.75 && medianResidualM <= 0.05 && quadrantsSupported === 4;
    }
    return groundCells >= 8 && inlierRatio >= 0.65 && medianResidualM <= 0.05 && quadrantsSupported >= 3;
  }

  function checkGroundGeometry(boxes, pbf, R, stats = {}, tiltStatsOut = {}) {
    const floating = floatingSettings(R.data), tilt = tiltSettings(R.data);
    const { max_gap_m: maxGap } = floating;
    const tiltStats = Object.assign(tiltStatsOut, {
      enabled: tilt.enabled, total: 0, checked: 0, missingPcd: 0, noGround: 0, invalidBox: 0, lowConfidence: 0,
    });
    Object.assign(stats, { enabled: floating.enabled, total: 0, checked: 0, missingPcd: 0 });
    const floatingIssues = [], tiltedIssues = [];
    if (!floating.enabled && !tilt.enabled) return { floatingIssues, tiltedIssues, floating: stats, tiltStats };
    const byFrame = new Map();
    for (const b of boxes) {
      if (!byFrame.has(b.frame)) byFrame.set(b.frame, []);
      byFrame.get(b.frame).push(b);
    }
    for (const b of boxes) {
      const selected = b.client_id != null && b.client_id === stats.selectedClientId;
      const skipped = b.interpolated && !R.data.report_interpolated;
      const measurement = skipped ? { reason: 'interpolated' } : measureFloating(b, pbf?.[b.frame], maxGap, byFrame.get(b.frame));
      if (selected) stats.selected = { ...measurement, frame: b.frame, id: b.client_id };
      if (skipped) continue;
      if (floating.enabled) stats.total++;
      if (tilt.enabled) tiltStats.total++;
      if (measurement.reason) {
        if (measurement.reason === 'missing-pcd') {
          if (floating.enabled) stats.missingPcd++;
          if (tilt.enabled) tiltStats.missingPcd++;
        }
        else if (tilt.enabled && measurement.reason === 'invalid-box') tiltStats.invalidBox++;
        else if (tilt.enabled) tiltStats.noGround++;
        continue;
      }
      const { bottom, ground, gap, gaps, count, groundCells, slopeDeg } = measurement;
      if (floating.enabled) {
        stats.checked++;
        if (gap > maxGap + 1e-6) {
          floatingIssues.push(issue('floating_box', 'medium', b,
            `Khoảng hở nhỏ nhất ở bốn góc đáy là ${gap.toFixed(2)} m (ngưỡng ${maxGap} m).`, {
              details: {
                gap_m: +gap.toFixed(3), ground_z_m: +ground.toFixed(3), bottom_z_m: +bottom.toFixed(3),
                ground_points: count, ground_cells: groundCells, ground_slope_deg: +slopeDeg.toFixed(1),
                corner_gaps_m: gaps.map((v) => +v.toFixed(3)),
                max_gap_m: maxGap, ...(b.client_id == null ? {} : { client_id: b.client_id }),
              },
            }));
        }
      }
      if (tilt.enabled && !hasConfidentGround(measurement)) {
        tiltStats.lowConfidence++;
      }
      else if (tilt.enabled) {
        tiltStats.checked++;
        const { tiltAngleDeg, groundNormal } = measurement;
        if (tiltAngleDeg + TILT_ANGLE_EPSILON_DEG >= tilt.warning_deg) {
          const severity = tiltAngleDeg + TILT_ANGLE_EPSILON_DEG >= tilt.high_deg ? 'high' : 'medium';
          tiltedIssues.push(issue('tilted_box', severity, b,
            `Box nghiêng tổng ${tiltAngleDeg.toFixed(1)}° so với mặt đường ước lượng ` +
            `(Side X–Z: ${formatProjectedTilt(measurement.tiltSideDeg)}; ` +
            `Front Y–Z: ${formatProjectedTilt(measurement.tiltFrontDeg)}).`, {
              details: {
                tilt_angle_deg: +tiltAngleDeg.toFixed(2), ground_normal: groundNormal.map((v) => +v.toFixed(5)),
                tilt_side_deg: measurement.tiltSideDeg == null ? null : +measurement.tiltSideDeg.toFixed(2),
                tilt_front_deg: measurement.tiltFrontDeg == null ? null : +measurement.tiltFrontDeg.toFixed(2),
                ground_points: count, ground_cells: groundCells, ground_slope_deg: +slopeDeg.toFixed(1),
                ground_candidate_cells: measurement.candidateCells,
                ground_inlier_ratio: +measurement.inlierRatio.toFixed(3),
                ground_median_residual_m: +measurement.medianResidualM.toFixed(3),
                ground_quadrants_supported: measurement.quadrantsSupported,
                warning_deg: tilt.warning_deg, high_deg: tilt.high_deg,
                ...(b.client_id == null ? {} : { client_id: b.client_id }),
              },
            }));
        }
      }
    }
    return { floatingIssues, tiltedIssues, floating: stats, tiltStats };
  }

  function checkFloating(boxes, pbf, R, stats = {}) {
    return checkGroundGeometry(boxes, pbf, R, stats).floatingIssues;
  }

  function checkTilted(boxes, pbf, R, stats = {}) {
    return checkGroundGeometry(boxes, pbf, R, stats).tiltedIssues;
  }

  // 2. kích thước
  function checkSize(boxes, R) {
    const cfg = R.data.size, fa = R.data.heading.front_axis || '+x';
    if (cfg.enabled === false) return [];
    const out = [];
    for (const b of boxes) {
      if (b.size.some((v) => v < (cfg.min_dim || 0.05))) {
        out.push(issue('bad_size', 'high', b, `Kích thước ≤ 0 hoặc quá nhỏ: [${b.size.map((v) => v.toFixed(2))}]`));
        continue;
      }
      const cls = R.cls(b.label);
      if (!cls) continue;
      const axisFree = !!cls.axis_free;
      const tol = Number(R.groupCfg(b.label).size_tolerance || 0);
      const [L, W] = lengthWidth(b, fa, axisFree);
      const bad = []; let worst = 0;
      for (const [n, v] of [['length', L], ['width', W], ['height', b.size[2]]]) {
        const [lo0, hi0] = cls.size[n];
        const lo = lo0 * (1 - tol), hi = hi0 * (1 + tol);
        if (v < lo - 1e-9 || v > hi + 1e-9) {
          worst = Math.max(worst, v < lo ? (lo - v) / Math.max(lo, 1e-6) : (v - hi) / Math.max(hi, 1e-6));
          const tolTxt = tol > 0 ? ` (±${Math.round(tol * 100)}%)` : '';
          bad.push(`${n}=${v.toFixed(2)}m (chuẩn ${lo0}–${hi0}m${tolTxt})`);
        }
      }
      if (bad.length) out.push(issue('bad_size', worst >= (cfg.high_if_off_by || 0.5) ? 'high' : 'medium', b, 'Kích thước phi lý cho class: ' + bad.join('; '), { details: { off_ratio: +worst.toFixed(3) } }));
    }
    return out;
  }

  // 2b. phạm vi khoảng cách
  function checkRange(boxes, R) {
    const cfg = R.data.range || {};
    if (!cfg.enabled) return [];
    const out = [];
    for (const b of boxes) {
      const g = R.groupCfg(b.label);
      if (g.max_range_m == null) continue;
      const d = Math.hypot(b.center[0], b.center[1]);
      if (d > g.max_range_m) {
        out.push(issue('out_of_range', d > g.max_range_m * 1.1 ? 'medium' : 'low', b,
          `Ngoài phạm vi cho phép: ${d.toFixed(1)} m > ${g.max_range_m} m (nhóm ${g.label || b.label})`,
          { details: { distance: +d.toFixed(2), max_range_m: g.max_range_m } }));
      }
    }
    return out;
  }

  // 2c. nhất quán kích thước theo track
  function median(xs) { const s = xs.slice().sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function checkSizeConsistency(boxes, R) {
    const cfg = R.data.size_consistency || {};
    if (!cfg.enabled) return [];
    const maxDev = Number(cfg.max_deviation ?? 0.05), fa = R.data.heading.front_axis || '+x';
    const tracks = new Map();
    for (const b of boxes) if (b.track_id != null && !b.interpolated) {
      if (!tracks.has(b.track_id)) tracks.set(b.track_id, []);
      tracks.get(b.track_id).push(b);
    }
    const out = [];
    for (const [tid, bs] of tracks) {
      if (bs.length < 2) continue;
      const cls = R.cls(bs[0].label) || {}, axisFree = !!cls.axis_free;
      const dims = bs.map((b) => [...lengthWidth(b, fa, axisFree), b.size[2]]);
      const med = [0, 1, 2].map((k) => median(dims.map((d) => d[k])));
      bs.forEach((b, idx) => {
        const d = dims[idx], diffs = []; let worst = 0;
        ['length', 'width', 'height'].forEach((name, k) => {
          const ref = med[k];
          if (ref <= 1e-6) return;
          const ratio = Math.abs(d[k] - ref) / ref;
          if (ratio > maxDev + 1e-6) {
            worst = Math.max(worst, ratio);
            diffs.push(`${name}=${d[k].toFixed(2)}m lệch ${(ratio * 100).toFixed(1)}% so với chuẩn track ${ref.toFixed(2)}m`);
          }
        });
        if (diffs.length) {
          out.push(issue('size_consistency', worst >= maxDev * 3 ? 'high' : 'medium', b,
            `Kích thước không nhất quán trong track #${tid} (cho phép ±${Math.round(maxDev * 100)}%): ` + diffs.join('; '),
            { details: { max_deviation: +worst.toFixed(3) } }));
        }
      });
    }
    return out;
  }

  // 3. chồng nhau
  function checkOverlap(boxes, R) {
    const cfg = R.data.overlap;
    if (cfg.enabled === false) return [];
    const allowed = new Set((cfg.allowed_pairs || []).map((p) => [...new Set(p.map(normName))].sort().join('|')));
    const byFrame = new Map();
    for (const b of boxes) { if (!byFrame.has(b.frame)) byFrame.set(b.frame, []); byFrame.get(b.frame).push(b); }
    const out = [];
    for (const [f, bs] of byFrame) {
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
        let a = bs[i], b = bs[j];
        if (a.id > b.id) [a, b] = [b, a];
        if (a.track_id != null && a.track_id === b.track_id) continue;
        const ca = R.canonical(a.label), cb = R.canonical(b.label);
        if (ca && cb && allowed.has([...new Set([normName(ca), normName(cb)])].sort().join('|'))) continue;
        const v = iou3d(a, b);
        if (v > cfg.max_iou) out.push(issue('overlap', v >= (cfg.high_iou || 0.5) ? 'high' : 'medium', a, `Chồng nhau với #${b.id} (${b.label}), IoU 3D = ${v.toFixed(2)}`, { other_id: b.id, details: { iou: +v.toFixed(3) } }));
      }
    }
    return out;
  }

  // 4. hướng
  function frontVector(yaw, fa) {
    let v = fa[1] === 'x' ? [Math.cos(yaw), Math.sin(yaw)] : [-Math.sin(yaw), Math.cos(yaw)];
    return fa[0] === '+' ? v : [-v[0], -v[1]];
  }
  function trackVelocities(boxes, R) {
    const dt = R.data.dt_seconds || 0.5, cfg = R.data.heading, tracks = new Map();
    for (const b of boxes) if (b.track_id != null) { if (!tracks.has(b.track_id)) tracks.set(b.track_id, []); tracks.get(b.track_id).push(b); }
    const raw = new Map(), perFrame = new Map();
    for (const [tid, bs] of tracks) {
      bs.sort((a, b) => a.frame - b.frame);
      bs.forEach((b, i) => {
        const p = i > 0 ? bs[i - 1] : b, n = i + 1 < bs.length ? bs[i + 1] : b;
        if (n.frame === p.frame) return;
        const k = (n.frame - p.frame) * dt, v = [(n.center[0] - p.center[0]) / k, (n.center[1] - p.center[1]) / k];
        raw.set(`${tid}|${b.frame}`, v);
        if (R.isVehicle(bs[0].label) || cfg.vehicle_only === false) { if (!perFrame.has(b.frame)) perFrame.set(b.frame, []); perFrame.get(b.frame).push(v); }
      });
    }
    const ego = new Map();
    if ((cfg.ego_motion || 'median') === 'median') for (const [f, vs] of perFrame) if (vs.length >= 3) ego.set(f, [median(vs.map((v) => v[0])), median(vs.map((v) => v[1]))]);
    const out = new Map();
    for (const [k, v] of raw) { const e = ego.get(+k.split('|')[1]) || [0, 0]; out.set(k, [v[0] - e[0], v[1] - e[1]]); }
    return out;
  }
  function checkHeading(boxes, R) {
    const cfg = R.data.heading;
    if (cfg.enabled === false) return [];
    const fa = cfg.front_axis || '+x', dt = R.data.dt_seconds || 0.5, out = [], vel = trackVelocities(boxes, R);
    const vehOK = (b) => {
      const cls = R.cls(b.label) || {};
      if (cls.axis_free) return false;
      return cfg.vehicle_only === false || R.isVehicle(b.label);
    };
    for (const b of boxes) {
      if (b.track_id == null || !vehOK(b)) continue;
      const v = vel.get(`${b.track_id}|${b.frame}`);
      if (!v) continue;
      const sp = Math.hypot(v[0], v[1]);
      if (sp < (cfg.min_speed_mps || 1)) continue;
      const h = frontVector(yawOf(b), fa);
      const ang = deg(Math.acos(Math.max(-1, Math.min(1, (h[0] * v[0] + h[1] * v[1]) / sp))));
      if (ang > (cfg.reverse_angle_deg || 135)) out.push(issue('heading', 'high', b, `Hướng ngược chiều di chuyển: lệch ${ang.toFixed(0)}° (tốc độ ${sp.toFixed(1)} m/s)`, { details: { angle_deg: +ang.toFixed(1), speed: +sp.toFixed(2), kind: 'velocity' } }));
    }
    const flagged = new Set(out.map(key)), tracks = new Map(), maxRate = cfg.max_yaw_rate_deg_s;
    for (const b of boxes) if (b.track_id != null && !b.interpolated && vehOK(b)) { if (!tracks.has(b.track_id)) tracks.set(b.track_id, []); tracks.get(b.track_id).push(b); }
    for (const [tid, bs] of tracks) {
      bs.sort((a, b) => a.frame - b.frame);
      for (let i = 0; i + 1 < bs.length; i++) {
        const p = bs[i], n = bs[i + 1];
        if (flagged.has(`${p.id}|${p.frame}`) || flagged.has(`${n.id}|${n.frame}`)) continue;
        const d = Math.abs(deg(wrap(yawOf(n) - yawOf(p))));
        if (d > (cfg.flip_angle_deg || 150)) {
          out.push(issue('heading', 'medium', n, `Hướng đảo ${d.toFixed(0)}° so với frame ${p.frame} của cùng track`, { details: { angle_deg: +d.toFixed(1), kind: 'flip' } }));
        } else if (maxRate && d > 30) {
          const span = Math.max((n.frame - p.frame) * dt, dt), rate = d / span;
          if (rate > maxRate) out.push(issue('heading', 'medium', n, `Yaw nhảy ${d.toFixed(0)}° trong ${span.toFixed(1)}s (${rate.toFixed(0)}°/s > ${maxRate}°/s) so với frame ${p.frame}`, { details: { angle_deg: +d.toFixed(1), yaw_rate: +rate.toFixed(1), kind: 'yaw_jump' } }));
        }
      }
    }
    return out;
  }

  // Pose của cảm biến tại một frame, biểu diễn phép biến đổi LiDAR → hệ tọa độ cố định.
  function parseFramePoses(value) {
    if (!Array.isArray(value?.frames) || !value.frames.length) throw new Error('JSON pose cần có mảng frames.');
    const poses = new Map();
    for (const item of value.frames) {
      const { frame, time_s, translation, rotation, scene } = item ?? {};
      if (!Number.isSafeInteger(frame) || frame < 0) throw new Error('Frame trong JSON pose phải là số nguyên không âm.');
      if (poses.has(frame)) throw new Error(`Frame ${frame} bị trùng trong JSON pose.`);
      if (!Number.isFinite(time_s)) throw new Error(`time_s ở frame ${frame} phải là số giây.`);
      if (!Array.isArray(translation) || translation.length !== 3 || !translation.every(Number.isFinite)) {
        throw new Error(`translation ở frame ${frame} phải có 3 số.`);
      }
      if (!Array.isArray(rotation) || rotation.length !== 4 || !rotation.every(Number.isFinite)) {
        throw new Error(`rotation ở frame ${frame} phải là quaternion [w, x, y, z].`);
      }
      const norm = Math.hypot(...rotation);
      if (!Number.isFinite(norm) || norm <= 1e-12) throw new Error(`rotation không hợp lệ ở frame ${frame}.`);
      if (scene != null && typeof scene !== 'string') throw new Error(`scene ở frame ${frame} phải là chuỗi.`);
      poses.set(frame, { time_s, translation, rotation: rotation.map((v) => v / norm), scene: scene ?? '' });
    }
    return poses;
  }

  function rotateByQuaternion([w, x, y, z], [vx, vy, vz]) {
    const tx = 2 * (y * vz - z * vy);
    const ty = 2 * (z * vx - x * vz);
    const tz = 2 * (x * vy - y * vx);
    return [
      vx + w * tx + y * tz - z * ty,
      vy + w * ty + z * tx - x * tz,
      vz + w * tz + x * ty - y * tx,
    ];
  }

  function headingSample(box, cfg, dt, pose) {
    const [rx, ry, yaw] = box.rot;
    const [cx, cy, cz] = box.center;
    if (![rx, ry, yaw, cx, cy, cz].every(Number.isFinite)) return null;
    const [x, y] = frontVector(yaw, cfg.front_axis || '+x');
    const sinX = Math.sin(rx), cosX = Math.cos(rx), pitch = x * Math.sin(ry);
    let front = [x * Math.cos(ry), y * cosX + pitch * sinX, y * sinX - pitch * cosX];
    let center = box.center;
    const fixed = cfg.reference_frame === 'fixed';
    if (pose && !fixed) {
      front = rotateByQuaternion(pose.rotation, front);
      center = rotateByQuaternion(pose.rotation, center).map((v, i) => v + pose.translation[i]);
    }
    if (Math.hypot(front[0], front[1]) < 1e-6) return null;
    return {
      box, center, yaw: Math.atan2(front[1], front[0]), time: pose?.time_s ?? box.frame * dt,
      scene: pose?.scene ?? '', hasPose: Boolean(pose), fixed: fixed || Boolean(pose),
    };
  }

  const headingDifference = (a, b) => Math.abs(deg(wrap(a - b)));

  function checkHeadingSegment(samples, cfg, out) {
    if (samples.length < 3) return;
    const fixed = samples[0].fixed;
    const outliers = new Set();
    for (let i = 1; i + 1 < samples.length; i++) {
      const before = samples[i - 1], current = samples[i], after = samples[i + 1];
      if (headingDifference(before.yaw, after.yaw) > 30) continue;
      const a = headingDifference(before.yaw, current.yaw);
      const b = headingDifference(current.yaw, after.yaw);
      const angle = Math.min(a, b);
      const rate = Math.min(a / (current.time - before.time), b / (after.time - current.time));
      const flip = angle > (cfg.flip_angle_deg || 150);
      const jump = fixed && cfg.max_yaw_rate_deg_s > 0 && angle > 30 && rate > cfg.max_yaw_rate_deg_s;
      if (!flip && !jump) continue;
      outliers.add(i);
      out.push(issue('heading', 'medium', current.box,
        `${flip ? 'Lật hướng' : 'Yaw nhảy'} ${angle.toFixed(0)}° giữa hai keyframe ${before.box.frame} và ${after.box.frame}.`, {
          details: {
            kind: flip ? 'flip' : 'yaw_jump', angle_deg: +angle.toFixed(1), yaw_rate: +rate.toFixed(1),
            previous_frame: before.box.frame, next_frame: after.box.frame,
          },
        }));
    }
    if (!fixed) return;

    let opposite = [];
    function reportOppositeRun() {
      if (opposite.length >= 3) {
        for (const { box, angle, speed } of opposite) {
          out.push(issue('heading', 'medium', box,
            `Nghi ngờ ngược chiều di chuyển: lệch ${angle.toFixed(0)}° (tốc độ ${speed.toFixed(1)} m/s) trong đoạn ${opposite.length} keyframe.`, {
              details: { kind: 'velocity', angle_deg: +angle.toFixed(1), speed: +speed.toFixed(2), evidence_frames: opposite.length },
            }));
        }
      }
      opposite = [];
    }
    for (let i = 0; i < samples.length; i++) {
      const current = samples[i];
      const before = samples[Math.max(0, i - 1)], after = samples[Math.min(samples.length - 1, i + 1)];
      const dx = after.center[0] - before.center[0], dy = after.center[1] - before.center[1];
      const speed = Math.hypot(dx, dy) / (after.time - before.time);
      const angle = headingDifference(current.yaw, Math.atan2(dy, dx));
      if (!outliers.has(i) && speed >= (cfg.min_speed_mps || 1) && angle > (cfg.reverse_angle_deg || 135)) {
        opposite.push({ box: current.box, angle, speed });
      } else {
        reportOppositeRun();
      }
    }
    reportOppositeRun();
  }

  function checkTrackHeading(boxes, R, annotation, framePoses) {
    const cfg = R.data.heading;
    if (cfg.enabled === false) return [];
    const tracks = new Map();
    for (const box of boxes) {
      if (box.track_id == null || box.interpolated || R.cls(box.label)?.axis_free ||
          (cfg.vehicle_only !== false && !R.isVehicle(box.label))) continue;
      if (!tracks.has(box.track_id)) tracks.set(box.track_id, []);
      tracks.get(box.track_id).push(box);
    }
    const outside = new Map();
    for (const track of annotation?.tracks || []) {
      const frames = (track.shapes || []).filter((s) => s.outside).map((s) => s.frame);
      if (frames.length) outside.set(track.id, frames.sort((a, b) => a - b));
    }
    const dt = R.data.dt_seconds || 0.5;
    const out = [];
    for (const [id, track] of tracks) {
      const exits = outside.get(id) ?? [];
      let exitIndex = 0;
      let segment = [];
      for (const box of track.sort((a, b) => a.frame - b.frame)) {
        let crossedExit = false;
        while (exitIndex < exits.length && exits[exitIndex] <= box.frame) {
          crossedExit = true;
          exitIndex++;
        }
        const sample = box.occluded ? null : headingSample(box, cfg, dt, framePoses?.get(box.frame));
        const prev = segment.at(-1);
        if (prev && (crossedExit || !sample || prev.hasPose !== sample.hasPose || prev.scene !== sample.scene ||
            sample.time <= prev.time || sample.time - prev.time > dt * 2 + 1e-6)) {
          checkHeadingSegment(segment, cfg, out);
          segment = [];
        }
        if (sample) segment.push(sample);
      }
      checkHeadingSegment(segment, cfg, out);
    }
    return out;
  }

  // 5. quỹ đạo
  function checkTrajectory(boxes, R) {
    const cfg = R.data.trajectory || {};
    if (!cfg.enabled) return [];
    const vel = trackVelocities(boxes, R), out = [];
    for (const b of boxes) {
      if (b.track_id == null) continue;
      const cls = R.cls(b.label);
      if (!cls || cls.max_speed_mps == null) continue;
      const v = vel.get(`${b.track_id}|${b.frame}`);
      if (!v) continue;
      const sp = Math.hypot(v[0], v[1]), lim = Number(cls.max_speed_mps);
      if (sp > lim) out.push(issue('trajectory', sp > lim * 1.5 ? 'high' : 'medium', b, `Quỹ đạo nhảy bất thường: tốc độ ${sp.toFixed(1)} m/s > ${lim.toFixed(1)} m/s (${b.label})`, { details: { speed: +sp.toFixed(2), max_speed_mps: lim } }));
    }
    return out;
  }

  // 6. thuộc tính & track ID
  function checkAttributes(boxes, R, rawAnn, labels) {
    const cfg = R.data.attributes || {};
    if (!cfg.enabled) return [];
    const out = [], maxOcc = cfg.max_occluded_frames;
    if (maxOcc) {
      const tracks = new Map();
      for (const b of boxes) if (b.track_id != null) { if (!tracks.has(b.track_id)) tracks.set(b.track_id, []); tracks.get(b.track_id).push(b); }
      for (const [tid, bs] of tracks) {
        bs.sort((a, b) => a.frame - b.frame);
        let run = 0, startB = null, reported = false, prevF = null;
        for (const b of bs) {
          if (b.occluded && (prevF === null || b.frame === prevF + 1)) {
            if (run === 0) startB = b;
            run++;
            if (run > maxOcc && !reported) {
              const target = !startB.interpolated ? startB : b;
              out.push(issue('attributes', 'medium', target, `Track #${tid} bật occluded liên tiếp > ${maxOcc} frame (từ frame ${startB.frame}): cần kết thúc track`, { details: { kind: 'long_occluded' } }));
              reported = true;
            }
          } else {
            run = b.occluded ? 1 : 0;
            startB = b.occluded ? b : null;
            reported = false;
          }
          prevF = b.frame;
        }
      }
    }
    if (rawAnn) {
      const name = (id) => (labels && (labels[id] || labels[String(id)])) || `label_${id}`;
      const forbidBoth = cfg.forbid_occluded_and_outside !== false;
      const forbidReuse = cfg.forbid_track_reuse !== false;
      for (const s of rawAnn.shapes || []) {
        if (s.type === 'cuboid' && forbidBoth && s.occluded && s.outside) {
          out.push(issue('attributes', 'medium', { id: s.id, frame: s.frame, track_id: null, label: name(s.label_id) }, 'Bật đồng thời occluded và outside (vi phạm guideline)', { details: { kind: 'occluded_and_outside' } }));
        }
      }
      for (const t of rawAnn.tracks || []) {
        const lbl = name(t.label_id);
        const ks = (t.shapes || []).filter((s) => (s.type || 'cuboid') === 'cuboid').sort((a, b) => a.frame - b.frame);
        let outsideFrame = null;
        for (const s of ks) {
          if (forbidBoth && s.occluded && s.outside) {
            out.push(issue('attributes', 'medium', { id: s.id, frame: s.frame, track_id: t.id, label: lbl }, `Track #${t.id} bật đồng thời occluded và outside`, { details: { kind: 'occluded_and_outside' } }));
          }
          if (s.outside) outsideFrame = s.frame;
          else if (outsideFrame !== null && forbidReuse) {
            out.push(issue('attributes', 'high', { id: s.id, frame: s.frame, track_id: t.id, label: lbl }, `Tái sử dụng track_id #${t.id}: đã outside ở frame ${outsideFrame}, xuất hiện lại ở frame ${s.frame}`, { details: { outside_frame: outsideFrame, kind: 'track_reuse' } }));
            outsideFrame = null;
          }
        }
      }
    }
    return out;
  }

  function checkLidarFrame({ frame, points, boxes, floatingBoxes, selectedClientId }, R) {
    const pbf = points ? { [frame]: points } : null;
    const floating = { selectedClientId };
    const pointIssues = checkPoints(boxes, pbf, R);
    const ground = checkGroundGeometry(floatingBoxes, pbf, R, floating);
    return { pointIssues, floatingIssues: ground.floatingIssues, tiltedIssues: ground.tiltedIssues, floating, tiltStats: ground.tiltStats };
  }

  function keyframeIssueFilter(boxes, rawAnn) {
    const valid = new Set(boxes.filter((b) => !b.interpolated).map((b) => `${b.id}|${b.frame}`));
    if (rawAnn) {
      (rawAnn.shapes || []).forEach((s) => valid.add(`${s.id}|${s.frame}`));
      (rawAnn.tracks || []).forEach((t) => (t.shapes || []).forEach((s) => valid.add(`${s.id}|${s.frame}`)));
    }
    return (i) => valid.has(key(i));
  }

  function sortIssues(issues) {
    const ord = { high: 0, medium: 1, low: 2 };
    return issues.sort((a, b) => a.frame - b.frame || ord[a.severity] - ord[b.severity] || (a.type < b.type ? -1 : a.type > b.type ? 1 : 0) || a.shape_id - b.shape_id);
  }

  function runChecks(boxes, R, pbf, rawAnn, labels, { floating, floatingBoxes = boxes, lidar, tiltStats, includeIssue, headingIssues } = {}) {
    const ground = Array.isArray(lidar?.floatingIssues) && Array.isArray(lidar?.tiltedIssues)
      ? lidar
      : checkGroundGeometry(floatingBoxes, pbf, R, floating, tiltStats);
    let issues = [
      ...checkTaxonomy(boxes, R),
      ...(lidar?.pointIssues ?? checkPoints(boxes, pbf, R)),
      ...checkSize(boxes, R),
      ...checkRange(boxes, R),
      ...checkSizeConsistency(boxes, R),
      ...checkOverlap(boxes, R),
      ...(headingIssues ?? checkHeading(boxes, R)),
      ...checkTrajectory(boxes, R),
      ...checkAttributes(boxes, R, rawAnn, labels),
    ];
    if (!R.data.report_interpolated) {
      issues = issues.filter(includeIssue ?? keyframeIssueFilter(boxes, rawAnn));
    }
    for (const item of ground.floatingIssues) issues.push(item);
    for (const item of ground.tiltedIssues) issues.push(item);
    return sortIssues(issues);
  }

  // ---------------- PCD + zip (chỉ đọc)
  function parsePcd(buf) {
    const u8 = new Uint8Array(buf);
    const txt = new TextDecoder('latin1').decode(u8.subarray(0, 65536));
    const m = /^DATA[ \t]+(\w+)[ \t]*\r?\n/im.exec(txt);
    if (!m) throw new Error('PCD không hợp lệ');
    const head = txt.slice(0, m.index), start = m.index + m[0].length, kv = {};
    head.split('\n').forEach((l) => { const p = l.trim().split(/\s+/); if (p[0] && p[0][0] !== '#') kv[p[0].toUpperCase()] = p.slice(1); });
    const fields = (kv.FIELDS || []).map((f) => f.toLowerCase());
    const counts = kv.COUNT ? kv.COUNT.map(Number) : fields.map(() => 1);
    const axes = ['x', 'y', 'z'].map((axis) => fields.indexOf(axis));
    const n = Number(kv.POINTS?.[0]);
    if (!Number.isSafeInteger(n) || n < 0 || axes.some((axis) => axis < 0) ||
        counts.length !== fields.length || counts.some((c) => !Number.isSafeInteger(c) || c < 1)) {
      throw new Error('Header PCD thiếu POINTS hoặc trường tọa độ x, y, z hợp lệ');
    }
    const mode = m[1].toLowerCase();
    const body = u8.subarray(start);
    if (mode !== 'ascii' && mode !== 'binary') throw new Error('Chưa hỗ trợ PCD DATA ' + mode);
    if (n > body.length) throw new Error('PCD thiếu dữ liệu điểm');
    const out = new Float32Array(n * 3);
    let k = 0;
    const append = (x, y, z) => {
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        out[k++] = x;
        out[k++] = y;
        out[k++] = z;
      }
    };

    if (mode === 'ascii') {
      let stride = 0;
      const offsets = counts.map((count) => { const offset = stride; stride += count; return offset; });
      const [x, y, z] = axes.map((axis) => offsets[axis]);
      let read = 0;
      for (const line of new TextDecoder().decode(body).split(/\r?\n/)) {
        const text = line.trim();
        if (!text || text.startsWith('#')) continue;
        if (read >= n) break;
        const cols = text.split(/\s+/);
        if (cols.length < stride) throw new Error('PCD ASCII thiếu cột dữ liệu');
        append(Number(cols[x]), Number(cols[y]), Number(cols[z]));
        read++;
      }
      if (read < n) throw new Error('PCD ASCII thiếu điểm so với header');
    } else {
      const sizes = (kv.SIZE || []).map(Number);
      if (sizes.length !== fields.length || sizes.some((size) => !Number.isSafeInteger(size) || size < 1) ||
          axes.some((axis) => kv.TYPE?.[axis]?.toUpperCase() !== 'F' || sizes[axis] !== 4)) {
        throw new Error('Tọa độ x, y, z trong PCD binary phải là float32');
      }
      let stride = 0;
      const offsets = sizes.map((size, i) => { const offset = stride; stride += size * counts[i]; return offset; });
      if (body.length < n * stride) throw new Error('PCD binary thiếu điểm so với header');
      const [x, y, z] = axes.map((axis) => offsets[axis]);
      const dv = new DataView(body.buffer, body.byteOffset, body.byteLength);
      for (let i = 0; i < n; i++) {
        const offset = i * stride;
        append(dv.getFloat32(offset + x, true), dv.getFloat32(offset + y, true), dv.getFloat32(offset + z, true));
      }
    }
    return out.subarray(0, k);
  }
  async function readZip(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    let e = u8.length - 22;
    while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('Không phải file zip');
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const files = [];
    for (let i = 0; i < n; i++) {
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      files.push({ name: new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl)), method, csize, lo });
      p += 46 + nl + el + cl;
    }
    files.sort((a, b) => (a.name < b.name ? -1 : 1));
    const out = [];
    for (const f of files) {
      const ds = f.lo + 30 + dv.getUint16(f.lo + 26, true) + dv.getUint16(f.lo + 28, true), raw = u8.slice(ds, ds + f.csize);
      let data = raw.buffer;
      if (f.method === 8) data = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
      out.push({ name: f.name, data });
    }
    return out;
  }

  const api = {
    ISSUE_META, floatingSettings, tiltSettings, loadAnnotations, withLiveFrame, iou3d, makeRules, validateProfile, runChecks, checkLidarFrame,
    keyframeIssueFilter, sortIssues, parseFramePoses, checkTrackHeading,
    checkTaxonomy, checkPoints, checkFloating, checkTilted, checkGroundGeometry, checkSize, checkRange, checkSizeConsistency, checkOverlap, checkHeading, checkTrajectory, checkAttributes,
    parsePcd, readZip, pointsInBox,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.QC = api;
})(typeof self !== 'undefined' ? self : this);
