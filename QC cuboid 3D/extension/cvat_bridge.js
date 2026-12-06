// Cầu nối chạy trong MAIN world của trang CVAT (chỉ đọc state & điều khiển UI local, không gọi API ghi).
// Giúp nhảy frame và inspect/focus cuboid trực tiếp KHÔNG reload trang.
(function () {
  if (window.__QC_CVAT_BRIDGE__) return;
  window.__QC_CVAT_BRIDGE__ = true;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function findReduxStore() {
    const roots = [document.getElementById('root'), document.querySelector('#root > div'), document.body].filter(Boolean);
    for (const root of roots) {
      const key = Object.keys(root).find((k) => k.startsWith('__reactContainer$') || k.startsWith('__reactFiber$'));
      if (!key) continue;
      const start = root[key];
      const q = [start];
      const seen = new Set();
      let steps = 0;
      while (q.length && steps < 400) {
        const node = q.shift();
        if (!node || seen.has(node)) continue;
        seen.add(node);
        steps++;
        const candidates = [
          node.memoizedProps && node.memoizedProps.store,
          node.pendingProps && node.pendingProps.store,
          node.stateNode && node.stateNode.store,
          node.memoizedState && node.memoizedState.element && node.memoizedState.element.props && node.memoizedState.element.props.store,
        ];
        for (const c of candidates) {
          if (c && typeof c.getState === 'function' && typeof c.dispatch === 'function') return c;
        }
        if (node.child) q.push(node.child);
        if (node.sibling) q.push(node.sibling);
      }
    }
    return null;
  }

  function findFrameInput() {
    return (
      document.querySelector('.cvat-player-frame-selector input') ||
      document.querySelector('input.cvat-player-frame-selector') ||
      document.querySelector('[class*="player-frame-selector"] input')
    );
  }

  function getCurrentFrame() {
    const store = findReduxStore();
    try {
      const f = store && store.getState()?.annotation?.player?.frame?.number;
      if (Number.isInteger(f)) return f;
    } catch (_) {}
    const inp = findFrameInput();
    if (inp && inp.value !== '' && !Number.isNaN(Number(inp.value))) return Number(inp.value);
    return null;
  }

  async function goToFrame(targetFrame) {
    const cur = getCurrentFrame();
    if (cur === targetFrame) return { ok: true, method: 'already_here' };

    // Cách 1: điều khiển ô nhập frame của CVAT player (không reload trang, hoạt động ổn định qua nhiều phiên bản CVAT)
    const inp = findFrameInput();
    if (inp) {
      try {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        inp.focus();
        setter.call(inp, String(targetFrame));
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.dispatchEvent(new Event('change', { bubbles: true }));
        inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
        inp.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
        inp.blur();
      } catch (_) {}
    }

    // Chờ frame chuyển xong (tối đa 3.5 giây)
    for (let i = 0; i < 45; i++) {
      if (getCurrentFrame() === targetFrame) {
        await sleep(160); // chờ states và canvas3d cập nhật xong
        return { ok: true, method: 'player_input' };
      }
      await sleep(80);
    }
    return { ok: false, reason: 'Không tự chuyển được frame trong CVAT player' };
  }

  function serializeStateCuboid(state, meshByClientId) {
    if (!state || state.shapeType !== 'cuboid' || state.isGroundTruth ||
        !['shape', 'track'].includes(state.objectType)) return null;
    const rawPts = state.points?.slice(0, 9);
    if (!rawPts || rawPts.length !== 9 || !Array.from(rawPts).every(Number.isFinite)) return null;
    const points = Array.from(rawPts);
    const mesh = meshByClientId?.get(state.clientID);
    if (mesh?.position && mesh?.rotation && mesh?.scale) {
      const mp = [
        mesh.position.x, mesh.position.y, mesh.position.z,
        mesh.rotation.x, mesh.rotation.y, mesh.rotation.z,
        mesh.scale.x, mesh.scale.y, mesh.scale.z,
      ];
      if (mp.every(Number.isFinite) && mp[6] > 0 && mp[7] > 0 && mp[8] > 0) {
        for (let i = 0; i < 9; i++) points[i] = mp[i];
      }
    }
    return {
      clientId: state.clientID,
      serverId: state.serverID ?? null,
      objectType: state.objectType,
      points,
      label: state.label?.name,
      outside: !!state.outside,
      occluded: !!state.occluded,
      keyframe: state.keyframe !== false,
    };
  }

  function collectLiveMeshMap() {
    const map = new Map();
    try {
      const view = findPerspectiveView();
      const scene = view?.scene;
      if (scene && typeof scene.traverse === 'function') {
        scene.traverse((obj) => {
          const cid = Number(obj.name);
          if (Number.isInteger(cid) && cid >= 0 && obj.position && obj.rotation && obj.scale &&
              (obj.isMesh || obj.isGroup || obj.isObject3D) && obj.scale.x > 0 && obj.scale.y > 0 && obj.scale.z > 0) {
            // Chỉ lấy mesh cuboid thật (scale != 1,1,1 hoặc có geometry/children cuboid)
            if (obj.geometry || obj.children?.some((ch) => ch.isLineSegments || ch.isMesh)) {
              if (!map.has(cid)) map.set(cid, obj);
            }
          }
        });
      }
    } catch (_) {}
    return map;
  }

  async function readFrameCuboids(jobId) {
    const annotation = findReduxStore()?.getState()?.annotation;
    const frame = annotation?.player?.frame;
    const annotations = annotation?.annotations;
    const jobInst = annotation?.job?.instance;
    if ((jobInst?.id != null && Number(jobInst.id) !== Number(jobId)) || !Number.isInteger(frame?.number) ||
        frame.fetching || annotations?.initialized === false || !Array.isArray(annotations?.states)) {
      return { ok: false };
    }
    const meshMap = collectLiveMeshMap();
    const cuboids = [];
    for (const state of annotations.states) {
      if (state.frame !== frame.number) continue;
      const item = serializeStateCuboid(state, meshMap);
      if (item) cuboids.push(item);
    }

    // Nếu job đang có thay đổi chưa Save ở các frame khác, đọc thêm trực tiếp từ bộ nhớ cvat-core (chỉ đọc)
    let byFrame = null;
    try {
      const startFrame = Number.isInteger(jobInst?.startFrame) ? jobInst.startFrame : frame.number;
      const stopFrame = Number.isInteger(jobInst?.stopFrame) ? jobInst.stopFrame : frame.number;
      const hasUnsaved = typeof jobInst?.annotations?.hasUnsavedChanges === 'function'
        ? jobInst.annotations.hasUnsavedChanges()
        : false;
      if (hasUnsaved && typeof jobInst?.annotations?.get === 'function' && stopFrame - startFrame <= 200) {
        byFrame = { [frame.number]: cuboids };
        for (let f = startFrame; f <= stopFrame; f++) {
          if (f === frame.number) continue;
          const states = await jobInst.annotations.get(f);
          if (!Array.isArray(states)) continue;
          const list = [];
          for (const st of states) {
            const item = serializeStateCuboid(st, null);
            if (item) list.push(item);
          }
          if (list.length) byFrame[f] = list;
        }
      }
    } catch (_) {}

    return {
      ok: true,
      frame: frame.number,
      selectedClientId: annotations.activatedStateID ?? null,
      cuboids,
      ...(byFrame ? { byFrame } : {}),
    };
  }

  function findClientState(store, shapeId, trackId, clientId) {
    if (!store) return null;
    try {
      const states = store.getState()?.annotation?.annotations?.states || [];
      if (Number.isInteger(clientId)) {
        const byClient = states.find((s) => s.clientID === clientId && s.shapeType === 'cuboid');
        if (byClient) return byClient;
      }
      if (trackId != null) {
        const byTrack = states.find((s) => s.serverID === trackId && s.objectType === 'track');
        if (byTrack) return byTrack;
      }
      const byShape = states.find((s) => s.serverID === shapeId && s.objectType === 'shape');
      if (byShape) return byShape;
      return states.find((s) => s.serverID === trackId || s.serverID === shapeId) || null;
    } catch (_) {
      return null;
    }
  }

  function getServerToClientMap() {
    const store = findReduxStore();
    const map = {};
    try {
      const states = store?.getState()?.annotation?.annotations?.states || [];
      for (const s of states) {
        if (s.serverID != null && s.clientID != null) {
          map[`${s.objectType}:${s.serverID}`] = s.clientID;
        }
      }
    } catch (_) {}
    return map;
  }

  function focusInCvat(store, stateObj) {
    const clientID = stateObj.clientID;
    const canvas = store?.getState()?.annotation?.canvas?.instance;
    let activated = false;

    // 1. Kích hoạt trực tiếp trên Canvas3d instance (mở khung Top/Side/Front + highlight khối 3D như khi ấn vào cuboid)
    try {
      if (canvas && typeof canvas.activate === 'function') {
        canvas.activate(clientID, null);
        activated = true;
      }
    } catch (_) {}

    // 2. Đồng bộ Redux active state nếu cần
    try {
      if (store) {
        store.dispatch({
          type: 'ACTIVATE_OBJECT',
          payload: { activatedStateID: clientID, activatedAttributeID: null },
        });
      }
    } catch (_) {}

    // 3. Cuộn & làm nổi bật card tương ứng ở sidebar Objects bên phải
    const item =
      document.getElementById(`cvat-objects-sidebar-state-item-${clientID}`) ||
      document.querySelector(`[id="cvat-objects-sidebar-state-item-${clientID}"]`);
    if (item) {
      try {
        item.scrollIntoView({ behavior: 'smooth', block: 'center' });
        item.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
        item.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        // Dùng thao tác nhấp đúp của CVAT để focus màn hình Perspective.
        item.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }));
        const prevOutline = item.style.outline;
        const prevShadow = item.style.boxShadow;
        item.style.outline = '2px solid #ef4444';
        item.style.boxShadow = '0 0 0 4px rgba(239,68,68,0.28)';
        setTimeout(() => {
          item.style.outline = prevOutline;
          item.style.boxShadow = prevShadow;
        }, 1800);
        activated = true;
      } catch (_) {}
    } else if (typeof canvas?.focus === 'function') {
      try {
        canvas.focus(clientID);
        activated = true;
      } catch (_) {}
    }

    return { activated, clientID };
  }

  async function inspectObject({ frame, shapeId, trackId, clientId }) {
    const nav = await goToFrame(frame);
    if (!nav.ok) return { ok: false, message: nav.reason };

    const store = findReduxStore();
    // Chờ canvas tải frame đích trước khi yêu cầu camera focus vào cuboid.
    let target = null;
    let canvasLoading = false;
    for (let i = 0; i < 30; i++) {
      const annotation = store?.getState()?.annotation;
      const currentFrame = annotation?.player?.frame?.number;
      if (Number.isInteger(currentFrame) && currentFrame !== frame) {
        return { ok: false, message: `CVAT đã chuyển sang frame ${currentFrame}.` };
      }
      canvasLoading = annotation?.canvas?.ready === false;
      if (!canvasLoading) {
        target = findClientState(store, shapeId, trackId, clientId);
        if (target) break;
      }
      await sleep(80);
    }

    if (!target) {
      return {
        ok: true,
        focused: false,
        message: canvasLoading
          ? `Frame ${frame} · CVAT vẫn đang tải khung 3D.`
          : `Đã nhảy tới frame ${frame} (không tìm thấy object trong sidebar của frame này — có thể đã xóa hoặc outside)`,
      };
    }

    const res = focusInCvat(store, target);
    return {
      ok: true,
      focused: res.activated,
      clientID: res.clientID,
      message: `Frame ${frame} · đang inspect #${res.clientID} (server #${trackId ?? shapeId})`,
    };
  }

  // ---------------- tùy chỉnh hiển thị 3D cục bộ (chỉ đổi màu vật liệu Three.js trong trình duyệt)
  let displayConfig = {
    cuboidDotEnabled: false,
    cuboidDotColor: '#facc15',
    cuboidDotSize: 8,
    lidarDotEnabled: false,
    lidarDotColor: '#38bdf8',
    lidarDotSize: 2,
    showDistanceHud: false,
    showDistance3d: false,
    showCamera2d: false,
  };
  let displayTimer = null;
  let overlayRaf = null;
  let calibrationData = null;

  // ---------------- HUD khoảng cách LiDAR & chiếu box 3D lên 6 ảnh camera 2D (100% cục bộ, chỉ đọc)
  const BOX_EDGES_FRONT = [[0, 1], [1, 2], [2, 3], [3, 0]];
  const BOX_EDGES_OTHER = [[4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];

  function readLiveSceneCuboids() {
    const annotation = findReduxStore()?.getState()?.annotation;
    const frame = annotation?.player?.frame;
    const annotations = annotation?.annotations;
    if (!Number.isInteger(frame?.number) || !Array.isArray(annotations?.states)) return null;
    const cuboids = [];
    for (const s of annotations.states) {
      if (s.frame !== frame.number || s.shapeType !== 'cuboid' || s.outside) continue;
      const pts = s.points?.slice(0, 9);
      if (!pts || pts.length !== 9 || !pts.every(Number.isFinite)) continue;
      cuboids.push({
        clientId: s.clientID,
        serverId: s.serverID ?? null,
        label: s.label?.name || 'cuboid',
        points: pts,
      });
    }
    return {
      frame: frame.number,
      selectedClientId: annotations.activatedStateID ?? null,
      cuboids,
    };
  }

  function cuboidCorners3d(pts) {
    const [cx, cy, cz, rx, ry, rz, dx, dy, dz] = pts;
    const hx = dx / 2, hy = dy / 2, hz = dz / 2;
    const cX = Math.cos(rx), sX = Math.sin(rx);
    const cY = Math.cos(ry), sY = Math.sin(ry);
    const cZ = Math.cos(rz), sZ = Math.sin(rz);
    const local = [
      [hx, hy, hz], [hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz],
      [-hx, hy, hz], [-hx, -hy, hz], [-hx, -hy, -hz], [-hx, hy, -hz],
    ];
    return local.map(([lx, ly, lz]) => {
      // Three.js Euler('XYZ'): Rx * Ry * Rz
      const x1 = cZ * lx - sZ * ly;
      const y1 = sZ * lx + cZ * ly;
      const z1 = lz;
      const x2 = cY * x1 + sY * z1;
      const y2 = y1;
      const z2 = -sY * x1 + cY * z1;
      const x3 = x2;
      const y3 = cX * y2 - sX * z2;
      const z3 = sX * y2 + cX * z2;
      return [cx + x3, cy + y3, cz + z3];
    });
  }

  function mulMat4Vec4(m, x, y, z, w) {
    // Column-major 4x4 (Three.js Matrix4.elements)
    return [
      m[0] * x + m[4] * y + m[8] * z + m[12] * w,
      m[1] * x + m[5] * y + m[9] * z + m[13] * w,
      m[2] * x + m[6] * y + m[10] * z + m[14] * w,
      m[3] * x + m[7] * y + m[11] * z + m[15] * w,
    ];
  }

  function ensureOverlayElements() {
    let hud = document.getElementById('qc-cvat-dist-hud');
    if (displayConfig.showDistanceHud) {
      if (!hud) {
        hud = document.createElement('div');
        hud.id = 'qc-cvat-dist-hud';
        hud.style.cssText = [
          'position:fixed', 'left:62px', 'bottom:16px', 'z-index:9995', 'pointer-events:none',
          'background:rgba(16,18,22,0.88)', 'color:#f4f4f5', 'border:1px solid #484d5b',
          'padding:6px 11px', 'border-radius:6px', 'font:600 12px/1.4 ui-monospace,Consolas,monospace',
          'box-shadow:0 4px 14px rgba(0,0,0,0.35)', 'white-space:nowrap',
        ].join(';');
        document.body.appendChild(hud);
      }
    } else if (hud) {
      hud.remove();
      hud = null;
    }

    let canvas = document.getElementById('qc-cvat-overlay-canvas');
    const needCanvas = displayConfig.showDistance3d || (displayConfig.showCamera2d && calibrationData);
    if (needCanvas) {
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.id = 'qc-cvat-overlay-canvas';
        canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9990;';
        document.body.appendChild(canvas);
      }
    } else if (canvas) {
      canvas.remove();
      canvas = null;
    }
    return { hud, canvas };
  }

  function findPerspectiveView() {
    const store = findReduxStore();
    const canvasInst = store?.getState()?.annotation?.canvas?.instance;
    const { views } = collectThreeContext(canvasInst);
    if (!views.length) return null;
    const persp = views.find((v) => v.camera?.isPerspectiveCamera) ||
      views.find((v) => v.renderer?.domElement?.closest?.('.cvat-canvas3d-perspective'));
    if (persp) return persp;
    return views.slice().sort((a, b) => {
      const ra = a.renderer?.domElement?.getBoundingClientRect?.() || { width: 0, height: 0 };
      const rb = b.renderer?.domElement?.getBoundingClientRect?.() || { width: 0, height: 0 };
      return rb.width * rb.height - ra.width * ra.height;
    })[0];
  }

  function normCamKey(name) {
    return String(name || '').trim().replace(/\.(jpg|jpeg|png|webp)$/i, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  function lookupCameraCalib(frame, rawName) {
    if (!calibrationData || !rawName) return null;
    const key = normCamKey(rawName);
    if (!key) return null;
    const frameMap = calibrationData.frames?.[String(frame)];
    if (frameMap && typeof frameMap === 'object') {
      for (const [k, v] of Object.entries(frameMap)) {
        if (normCamKey(k) === key) return v;
      }
    }
    const camMap = calibrationData.cameras;
    if (camMap && typeof camMap === 'object') {
      for (const [k, v] of Object.entries(camMap)) {
        if (normCamKey(k) === key) return v;
      }
    }
    return null;
  }

  function extractCameraCalibForElement(el, frame) {
    const container = el.closest('.react-grid-item, [class*="context-image"], [class*="related-file"], .ant-card')
      || el.parentElement?.parentElement;
    if (container) {
      const candidates = container.querySelectorAll('span, div, p, strong, h4, h5, label, header');
      for (const node of candidates) {
        if (node.contains(el) || node.children.length > 0) continue;
        const txt = (node.textContent || '').trim();
        if (!txt || txt.length > 48) continue;
        const calib = lookupCameraCalib(frame, txt);
        if (calib) return { camName: txt, calib };
      }
      // Fallback: quét textContent ngắn của container nếu header bọc thêm icon
      const headerEl = container.querySelector('[class*="header"], [class*="title"]');
      if (headerEl) {
        for (const token of (headerEl.textContent || '').split(/\s+/)) {
          const calib = lookupCameraCalib(frame, token);
          if (calib) return { camName: token, calib };
        }
      }
    }
    const fallbackName = el.alt || el.title || el.getAttribute?.('aria-label') || '';
    const calib = lookupCameraCalib(frame, fallbackName);
    return calib ? { camName: fallbackName, calib } : null;
  }

  function findCameraSurfaceElements(frame) {
    const out = [];
    const seenContainers = new Set();
    const nodes = document.querySelectorAll('canvas, img');
    for (const el of nodes) {
      if (el.id === 'qc-cvat-overlay-canvas') continue;
      if (el.closest('#qc-root, .cvat-canvas3d-perspective, .cvat-canvas3d-orthographic-views')) continue;
      if (el.tagName === 'IMG' && (!el.complete || el.naturalWidth < 64 || el.naturalHeight < 64)) continue;
      if (el.tagName === 'CANVAS' && (el.width < 64 || el.height < 64)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 60 || rect.height < 40) continue;
      const found = extractCameraCalibForElement(el, frame);
      if (!found?.calib?.intrinsic || !found?.calib?.extrinsic) continue;
      const container = el.closest('.react-grid-item') || el;
      if (seenContainers.has(container)) continue;
      seenContainers.add(container);
      out.push({ el, rect, camName: found.camName, calib: found.calib });
    }
    return out;
  }

  function projectPointToCam(extrinsic, intrinsic, pt) {
    const [x, y, z] = pt;
    const cx = extrinsic[0][0] * x + extrinsic[0][1] * y + extrinsic[0][2] * z + extrinsic[0][3];
    const cy = extrinsic[1][0] * x + extrinsic[1][1] * y + extrinsic[1][2] * z + extrinsic[1][3];
    const cz = extrinsic[2][0] * x + extrinsic[2][1] * y + extrinsic[2][2] * z + extrinsic[2][3];
    return [cx, cy, cz];
  }

  function drawProjectedEdge(ctx, p1, p2, intrinsic, sx, sy, ox, oy) {
    const NEAR = 0.15;
    let a = p1, b = p2;
    if (a[2] < NEAR && b[2] < NEAR) return;
    if (a[2] < NEAR || b[2] < NEAR) {
      const t = (NEAR - a[2]) / (b[2] - a[2]);
      const clipped = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), NEAR];
      if (a[2] < NEAR) a = clipped;
      else b = clipped;
    }
    const u1 = (intrinsic[0][0] * a[0] + intrinsic[0][2] * a[2]) / a[2];
    const v1 = (intrinsic[1][1] * a[1] + intrinsic[1][2] * a[2]) / a[2];
    const u2 = (intrinsic[0][0] * b[0] + intrinsic[0][2] * b[2]) / b[2];
    const v2 = (intrinsic[1][1] * b[1] + intrinsic[1][2] * b[2]) / b[2];
    ctx.moveTo(ox + u1 * sx, oy + v1 * sy);
    ctx.lineTo(ox + u2 * sx, oy + v2 * sy);
  }

  function computeCameraPhotoBounds(el, rect, calW, calH) {
    // Khớp chuẩn tỉ lệ khung hình gốc của camera (vd 1600x900) nằm giữa vùng hiển thị thực tế của canvas/img
    const fitScale = Math.min(rect.width / calW, rect.height / calH);
    const drawW = calW * fitScale;
    const drawH = calH * fitScale;
    const ox = rect.left + (rect.width - drawW) / 2;
    const oy = rect.top + (rect.height - drawH) / 2;
    return { ox, oy, drawW, drawH };
  }

  function renderOverlays() {
    const { hud, canvas } = ensureOverlayElements();
    const live = readLiveSceneCuboids();

    if (hud) {
      if (!live) {
        hud.style.display = 'none';
      } else {
        hud.style.display = 'block';
        const sel = live.selectedClientId != null
          ? live.cuboids.find((c) => c.clientId === live.selectedClientId)
          : null;
        if (sel) {
          const [x, y, z, , , , dx, dy, dz] = sel.points;
          const dist = Math.hypot(x, y);
          const color = dist > 50 ? '#f87171' : dist > 30 ? '#fbbf24' : '#4ade80';
          hud.innerHTML = `<span style="color:#a1a1aa">Box #${sel.clientId} (${sel.label})</span> · ` +
            `Cách xe LiDAR: <strong style="color:${color}">${dist.toFixed(1)} m</strong> ` +
            `<span style="color:#94a3b8">(x:${x.toFixed(1)}, y:${y.toFixed(1)}, z:${z.toFixed(1)})</span> · ` +
            `<span style="color:#cbd5e1">${dx.toFixed(2)}×${dy.toFixed(2)}×${dz.toFixed(2)} m</span>`;
        } else {
          hud.textContent = `Frame ${live.frame} · ${live.cuboids.length} cuboid (chọn 1 box để xem khoảng cách tới xe LiDAR)`;
        }
      }
    }

    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (canvas.width !== Math.round(vw * dpr) || canvas.height !== Math.round(vh * dpr)) {
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);
    if (!live || !live.cuboids.length) return;

    // Thu thập khung camera đang hiện trước để tránh nhãn 3D đè lên ảnh camera khi phóng to
    const surfaces = (displayConfig.showCamera2d && calibrationData) ? findCameraSurfaceElements(live.frame) : [];
    const occluderRects = [];
    if (displayConfig.showDistance3d) {
      document.querySelectorAll('.react-grid-item').forEach((item) => {
        if (item.querySelector('.cvat-canvas3d-perspective')) return;
        const r = item.getBoundingClientRect();
        if (r.width > 40 && r.height > 40) occluderRects.push(r);
      });
    }

    // 1. Nhãn khoảng cách (m) trực tiếp trên khung nhìn 3D Perspective
    if (displayConfig.showDistance3d) {
      const view = findPerspectiveView();
      const cam = view?.camera;
      const dom = view?.renderer?.domElement;
      if (cam?.matrixWorldInverse?.elements && cam?.projectionMatrix?.elements && dom) {
        const rect = dom.getBoundingClientRect();
        const midEl = rect.width > 40 && rect.height > 40
          ? document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
          : null;
        const perspVisible = midEl && (midEl === dom || dom.contains(midEl) || midEl.closest?.('.cvat-canvas3d-perspective'));
        if (perspVisible) {
          const mv = cam.matrixWorldInverse.elements;
          const mp = cam.projectionMatrix.elements;
          ctx.save();
          ctx.beginPath();
          ctx.rect(rect.left, rect.top, rect.width, rect.height);
          ctx.clip();
          ctx.font = '600 11px ui-monospace, Consolas, monospace';
          ctx.textBaseline = 'middle';
          for (const c of live.cuboids) {
            const [cx, cy, cz, , , , , , dz] = c.points;
            const dist = Math.hypot(cx, cy);
            const vView = mulMat4Vec4(mv, cx, cy, cz + dz / 2 + 0.35, 1);
            const vClip = mulMat4Vec4(mp, vView[0], vView[1], vView[2], vView[3]);
            if (vClip[3] <= 0.05) continue;
            const ndcX = vClip[0] / vClip[3];
            const ndcY = vClip[1] / vClip[3];
            const ndcZ = vClip[2] / vClip[3];
            if (ndcX < -1 || ndcX > 1 || ndcY < -1 || ndcY > 1 || ndcZ < -1 || ndcZ > 1) continue;
            const px = rect.left + (ndcX * 0.5 + 0.5) * rect.width;
            const py = rect.top + (-ndcY * 0.5 + 0.5) * rect.height;
            if (occluderRects.some((r) => px >= r.left && px <= r.right && py >= r.top && py <= r.bottom)) continue;
            const isSel = c.clientId === live.selectedClientId;
            const text = isSel ? `#${c.clientId} ${dist.toFixed(1)}m` : `${dist.toFixed(1)}m`;
            const tw = ctx.measureText(text).width;
            const bw = tw + 8, bh = 17;
            ctx.fillStyle = isSel ? 'rgba(217,160,91,0.95)' : 'rgba(16,18,22,0.82)';
            ctx.fillRect(px - bw / 2, py - bh / 2, bw, bh);
            ctx.strokeStyle = isSel ? '#101216' : (dist > 50 ? '#f87171' : '#484d5b');
            ctx.lineWidth = 1;
            ctx.strokeRect(px - bw / 2, py - bh / 2, bw, bh);
            ctx.fillStyle = isSel ? '#101216' : (dist > 50 ? '#fca5a5' : '#f4f4f5');
            ctx.fillText(text, px - tw / 2, py);
          }
          ctx.restore();
        }
      }
    }

    // 2. Chiếu khung box 3D lên ảnh 2D của 6 camera (tự đo khung ảnh thật trên canvas CVAT)
    if (displayConfig.showCamera2d && calibrationData) {
      for (const { el, rect, calib } of surfaces) {
        const calW = calib.width || (el.tagName === 'IMG' ? el.naturalWidth : el.width) || 1600;
        const calH = calib.height || (el.tagName === 'IMG' ? el.naturalHeight : el.height) || 900;
        const { ox, oy, drawW, drawH } = computeCameraPhotoBounds(el, rect, calW, calH);
        const sx = drawW / calW;
        const sy = drawH / calH;

        ctx.save();
        ctx.beginPath();
        ctx.rect(ox, oy, drawW, drawH);
        ctx.clip();
        for (const c of live.cuboids) {
          const corners3d = cuboidCorners3d(c.points);
          const camPts = corners3d.map((pt) => projectPointToCam(calib.extrinsic, calib.intrinsic, pt));
          if (camPts.every((p) => p[2] <= 0.15)) continue;
          const isSel = c.clientId === live.selectedClientId;

          ctx.beginPath();
          for (const [i, j] of BOX_EDGES_OTHER) {
            drawProjectedEdge(ctx, camPts[i], camPts[j], calib.intrinsic, sx, sy, ox, oy);
          }
          ctx.strokeStyle = isSel ? '#facc15' : '#38bdf8';
          ctx.lineWidth = isSel ? 2.4 : 1.4;
          ctx.stroke();

          ctx.beginPath();
          for (const [i, j] of BOX_EDGES_FRONT) {
            drawProjectedEdge(ctx, camPts[i], camPts[j], calib.intrinsic, sx, sy, ox, oy);
          }
          ctx.strokeStyle = isSel ? '#ef4444' : '#f97316';
          ctx.lineWidth = isSel ? 2.8 : 1.8;
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  function syncOverlayLoop() {
    const active = displayConfig.showDistanceHud || displayConfig.showDistance3d ||
      (displayConfig.showCamera2d && calibrationData);
    if (active && !overlayRaf) {
      let lastTick = 0;
      const tick = (now) => {
        overlayRaf = requestAnimationFrame(tick);
        if (now - lastTick < 50) return; // ~20fps mượt mà, cực nhẹ CPU
        lastTick = now;
        try {
          renderOverlays();
        } catch (_) {}
      };
      overlayRaf = requestAnimationFrame(tick);
    } else if (!active && overlayRaf) {
      cancelAnimationFrame(overlayRaf);
      overlayRaf = null;
      ensureOverlayElements();
    }
  }

  function collectThreeContext(canvasInstance) {
    const scenes = new Set();
    const views = [];
    if (!canvasInstance || typeof canvasInstance !== 'object') return { scenes: [], views: [] };

    const queue = [{ obj: canvasInstance, depth: 0 }];
    const seen = new Set();
    let visited = 0;

    while (queue.length && visited < 300) {
      const { obj, depth } = queue.shift();
      if (!obj || typeof obj !== 'object' || seen.has(obj)) continue;
      if (obj instanceof Node || obj === window || obj === document) continue;
      seen.add(obj);
      visited++;

      if (obj.isScene && Array.isArray(obj.children)) {
        scenes.add(obj);
        continue;
      }
      if (obj.scene && obj.scene.isScene) {
        scenes.add(obj.scene);
        if (obj.renderer && typeof obj.renderer.render === 'function' && obj.camera) {
          views.push(obj);
        }
      }
      if (depth >= 4) continue;

      let keys;
      try {
        keys = Object.keys(obj);
      } catch (_) {
        continue;
      }
      for (const k of keys) {
        if (k.startsWith('__')) continue;
        let val;
        try {
          val = obj[k];
        } catch (_) {
          continue;
        }
        if (val && typeof val === 'object' && !ArrayBuffer.isView(val)) {
          queue.push({ obj: val, depth: depth + 1 });
        }
      }
    }
    return { scenes: Array.from(scenes), views };
  }

  function parseHexColor(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    return m ? parseInt(m[1], 16) : null;
  }

  function materialsOf(obj) {
    if (!obj || !obj.material) return [];
    return Array.isArray(obj.material) ? obj.material.filter(Boolean) : [obj.material];
  }

  function isCuboidHandleObject(obj) {
    const name = String(obj.name || '');
    const parentName = String(obj.parent?.name || '');
    if (obj.isPoints) {
      const count = obj.geometry?.attributes?.position?.count ?? 0;
      return count > 0 && count <= 32;
    }
    if (obj.isMesh || obj.isSprite) {
      return /(resize|rotat|point|dot|handle|helper|corner|vertex|control)/i.test(name) ||
        /(resize|rotat|handle|control)/i.test(parentName);
    }
    return false;
  }

  function isLidarCloudObject(obj) {
    if (!obj.isPoints) return false;
    const count = obj.geometry?.attributes?.position?.count ?? 0;
    return count > 32;
  }

  function saveOriginalMaterial(mat) {
    if (!mat.userData) mat.userData = {};
    if (mat.userData.__qcOrig) return;
    mat.userData.__qcOrig = {
      hasColor: !!(mat.color && typeof mat.color.getHex === 'function'),
      colorHex: mat.color && typeof mat.color.getHex === 'function' ? mat.color.getHex() : null,
      hasVertexColors: 'vertexColors' in mat,
      vertexColors: mat.vertexColors,
      hasSize: typeof mat.size === 'number',
      size: mat.size,
      hasSizeAttenuation: typeof mat.sizeAttenuation === 'boolean',
      sizeAttenuation: mat.sizeAttenuation,
    };
  }

  function restoreMaterial(mat) {
    const orig = mat?.userData?.__qcOrig;
    if (!orig) return false;
    let changed = false;
    if (orig.hasColor && mat.color && mat.color.getHex() !== orig.colorHex) {
      mat.color.setHex(orig.colorHex);
      changed = true;
    }
    if (orig.hasVertexColors && mat.vertexColors !== orig.vertexColors) {
      mat.vertexColors = orig.vertexColors;
      changed = true;
    }
    if (orig.hasSize && mat.size !== orig.size) {
      mat.size = orig.size;
      changed = true;
    }
    if (orig.hasSizeAttenuation && mat.sizeAttenuation !== orig.sizeAttenuation) {
      mat.sizeAttenuation = orig.sizeAttenuation;
      changed = true;
    }
    delete mat.userData.__qcOrig;
    if (changed) mat.needsUpdate = true;
    return changed;
  }

  function applyColorToMaterial(mat, hexInt, sizeValue) {
    saveOriginalMaterial(mat);
    let changed = false;
    if (mat.color && typeof mat.color.setHex === 'function' && mat.color.getHex() !== hexInt) {
      mat.color.setHex(hexInt);
      changed = true;
    }
    if ('vertexColors' in mat && mat.vertexColors) {
      mat.vertexColors = false;
      changed = true;
    }
    if (typeof sizeValue === 'number' && Number.isFinite(sizeValue) && typeof mat.size === 'number') {
      if (Math.abs(mat.size - sizeValue) > 1e-4) {
        mat.size = sizeValue;
        changed = true;
      }
      if (typeof mat.sizeAttenuation === 'boolean' && mat.sizeAttenuation) {
        mat.sizeAttenuation = false;
        changed = true;
      }
    }
    if (changed) mat.needsUpdate = true;
    return changed;
  }

  function applyDisplayToCanvas() {
    const store = findReduxStore();
    const canvas = store?.getState()?.annotation?.canvas?.instance;
    const { scenes, views } = collectThreeContext(canvas);
    if (!scenes.length) {
      return { ok: true, scenes: 0, cuboidDots: 0, lidarClouds: 0 };
    }

    const cuboidHex = displayConfig.cuboidDotEnabled ? parseHexColor(displayConfig.cuboidDotColor) : null;
    const cuboidSize = Number(displayConfig.cuboidDotSize);
    const lidarHex = displayConfig.lidarDotEnabled ? parseHexColor(displayConfig.lidarDotColor) : null;
    const lidarSize = Number(displayConfig.lidarDotSize);

    let changed = false;
    let cuboidDots = 0;
    let lidarClouds = 0;

    for (const scene of scenes) {
      if (typeof scene.traverse !== 'function') continue;
      scene.traverse((obj) => {
        if (isCuboidHandleObject(obj)) {
          cuboidDots++;
          for (const mat of materialsOf(obj)) {
            if (cuboidHex !== null) {
              if (applyColorToMaterial(mat, cuboidHex, obj.isPoints && cuboidSize > 0 ? cuboidSize : null)) {
                changed = true;
              }
            } else if (restoreMaterial(mat)) {
              changed = true;
            }
          }
        } else if (isLidarCloudObject(obj)) {
          lidarClouds++;
          for (const mat of materialsOf(obj)) {
            if (lidarHex !== null) {
              if (applyColorToMaterial(mat, lidarHex, lidarSize > 0 ? lidarSize : null)) {
                changed = true;
              }
            } else if (restoreMaterial(mat)) {
              changed = true;
            }
          }
        }
      });
    }

    if (changed) {
      for (const view of views) {
        try {
          view.renderer.render(view.scene, view.camera);
        } catch (_) {}
      }
      try {
        if (typeof canvas.render === 'function') canvas.render();
      } catch (_) {}
    }

    return { ok: true, scenes: scenes.length, cuboidDots, lidarClouds };
  }

  function setDisplayConfig(next) {
    displayConfig = {
      cuboidDotEnabled: !!next?.cuboidDotEnabled,
      cuboidDotColor: next?.cuboidDotColor || '#facc15',
      cuboidDotSize: Number(next?.cuboidDotSize) || 8,
      lidarDotEnabled: !!next?.lidarDotEnabled,
      lidarDotColor: next?.lidarDotColor || '#38bdf8',
      lidarDotSize: Number(next?.lidarDotSize) || 2,
      showDistanceHud: !!next?.showDistanceHud,
      showDistance3d: !!next?.showDistance3d,
      showCamera2d: !!next?.showCamera2d,
    };
    const active = displayConfig.cuboidDotEnabled || displayConfig.lidarDotEnabled;
    if (active && !displayTimer) {
      displayTimer = setInterval(() => {
        try {
          applyDisplayToCanvas();
        } catch (_) {}
      }, 450);
    } else if (!active && displayTimer) {
      clearInterval(displayTimer);
      displayTimer = null;
    }
    syncOverlayLoop();
    try { renderOverlays(); } catch (_) {}
    return applyDisplayToCanvas();
  }

  function setCalibration(data) {
    calibrationData = data && typeof data === 'object' ? data : null;
    syncOverlayLoop();
    try { renderOverlays(); } catch (_) {}
    const nFrames = calibrationData?.frames ? Object.keys(calibrationData.frames).length : 0;
    const nCams = calibrationData?.cameras ? Object.keys(calibrationData.cameras).length : 0;
    return { ok: true, frames: nFrames, cameras: nCams };
  }

  window.addEventListener('message', async (ev) => {
    if (ev.source !== window || !ev.data || ev.data.source !== 'QC_EXT_TO_PAGE') return;
    const { reqId, action, payload } = ev.data;
    let result = { ok: false };
    try {
      if (action === 'GET_STATE') {
        result = { ok: true, frame: getCurrentFrame(), idMap: getServerToClientMap() };
      } else if (action === 'GET_FRAME_CUBOIDS') {
        result = await readFrameCuboids(payload.jobId);
      } else if (action === 'GO_FRAME') {
        result = await goToFrame(payload.frame);
      } else if (action === 'INSPECT') {
        result = await inspectObject(payload);
      } else if (action === 'SET_DISPLAY') {
        result = setDisplayConfig(payload);
      } else if (action === 'SET_CALIBRATION') {
        result = setCalibration(payload);
      }
    } catch (err) {
      result = { ok: false, message: err.message };
    }
    window.postMessage({ source: 'QC_PAGE_TO_EXT', reqId, result }, '*');
  });
})();
