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

  function readFrameCuboids(jobId) {
    const annotation = findReduxStore()?.getState()?.annotation;
    const frame = annotation?.player?.frame;
    const annotations = annotation?.annotations;
    if (annotation?.job?.instance?.id !== jobId || !Number.isInteger(frame?.number) ||
        frame.fetching || annotations?.initialized === false || !Array.isArray(annotations?.states)) {
      return { ok: false };
    }
    const cuboids = [];
    for (const state of annotations.states) {
      if (state.frame !== frame.number || state.shapeType !== 'cuboid' || state.isGroundTruth ||
          !['shape', 'track'].includes(state.objectType)) continue;
      const points = state.points?.slice(0, 9);
      if (!points || points.length !== 9 || !points.every(Number.isFinite)) continue;
      cuboids.push({
        clientId: state.clientID,
        serverId: state.serverID ?? null,
        objectType: state.objectType,
        points: Array.from(points),
        label: state.label?.name,
        outside: !!state.outside,
        occluded: !!state.occluded,
        keyframe: state.keyframe !== false,
      });
    }
    return { ok: true, frame: frame.number, selectedClientId: annotations.activatedStateID ?? null, cuboids };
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
  };
  let displayTimer = null;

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
    return applyDisplayToCanvas();
  }

  window.addEventListener('message', async (ev) => {
    if (ev.source !== window || !ev.data || ev.data.source !== 'QC_EXT_TO_PAGE') return;
    const { reqId, action, payload } = ev.data;
    let result = { ok: false };
    try {
      if (action === 'GET_STATE') {
        result = { ok: true, frame: getCurrentFrame(), idMap: getServerToClientMap() };
      } else if (action === 'GET_FRAME_CUBOIDS') {
        result = readFrameCuboids(payload.jobId);
      } else if (action === 'GO_FRAME') {
        result = await goToFrame(payload.frame);
      } else if (action === 'INSPECT') {
        result = await inspectObject(payload);
      } else if (action === 'SET_DISPLAY') {
        result = setDisplayConfig(payload);
      }
    } catch (err) {
      result = { ok: false, message: err.message };
    }
    window.postMessage({ source: 'QC_PAGE_TO_EXT', reqId, result }, '*');
  });
})();
