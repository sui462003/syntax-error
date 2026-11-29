// Giao diện QC cuboid 3D trong trang CVAT (local & online).
// CHỈ ĐỌC: chỉ gọi GET tới API của chính trang CVAT, không sửa annotation, không gửi dữ liệu ra ngoài.
(function () {
  if (document.getElementById('qc-root')) return;
  const QC = self.QC;
  const STORAGE_KEY = 'qc_custom_profiles_v1';
  const ACTIVE_KEY = 'qc_active_profile_v1';
  const BUILTIN_FILES = ['guideline_3d_cuboid_v1', 'default'];

  // ---------------- cầu nối sang MAIN world (nhảy frame & inspect không reload trang)
  let reqSeq = 1;
  const pending = new Map();
  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.source !== 'QC_PAGE_TO_EXT') return;
    const cb = pending.get(ev.data.reqId);
    if (cb) {
      pending.delete(ev.data.reqId);
      cb(ev.data.result);
    }
  });
  function bridge(action, payload) {
    return new Promise((resolve) => {
      const reqId = reqSeq++;
      const timer = setTimeout(() => {
        pending.delete(reqId);
        resolve({ ok: false, message: 'Không nhận được phản hồi từ CVAT page bridge' });
      }, 4500);
      pending.set(reqId, (res) => { clearTimeout(timer); resolve(res); });
      window.postMessage({ source: 'QC_EXT_TO_PAGE', reqId, action, payload }, '*');
    });
  }

  // ---------------- state
  const state = {
    builtins: {},     // name -> profile JSON
    customs: {},      // name -> profile JSON (lưu localStorage)
    activeName: 'guideline_3d_cuboid_v1',
    draft: null,      // profile đang sửa ở tab Profile
    jobId: null,
    boxesCount: 0,
    withPts: false,
    issues: [],
    dismissedCount: 0,
    frameMode: 'all', // 'all' | 'current' | 'specific'
    selectedFrame: '',
    currentCvatFrame: null,
    groupByFrame: true,
    filterType: 'all',
    filterSev: 'all',
  };

  function loadCustoms() {
    try { state.customs = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch (_) { state.customs = {}; }
  }
  function saveCustoms() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.customs));
  }
  function allProfiles() {
    return Object.assign({}, state.builtins, state.customs);
  }
  function getActiveProfile() {
    const all = allProfiles();
    return all[state.activeName] || all.guideline_3d_cuboid_v1 || all.default || Object.values(all)[0];
  }
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------------- tạo DOM
  const root = document.createElement('div');
  root.id = 'qc-root';
  root.innerHTML = `
    <div id="qc-panel">
      <span id="qc-resize" title="Kéo góc để đổi kích thước popup" aria-hidden="true"></span>
      <div class="qc-header">
        <div class="qc-title">
          <span>QC Cuboid 3D</span>
          <span class="qc-pill" id="qc-active-pill">guideline_3d_cuboid_v1</span>
        </div>
        <button class="qc-close" id="qc-close" title="Thu gọn">×</button>
      </div>
      <div class="qc-tabs">
        <button class="qc-tab active" data-tab="qc">Kiểm tra QC</button>
        <button class="qc-tab" data-tab="profile">Quản lý Profile</button>
        <button class="qc-tab" data-tab="help">Hướng dẫn</button>
      </div>
      <div class="qc-statusbar" id="qc-status">
        <span id="qc-status-text">Sẵn sàng · mở trang job CVAT rồi bấm Chạy QC</span>
        <span id="qc-frame-now"></span>
      </div>
      <div class="qc-body">
        <!-- TAB 1: QC -->
        <div class="qc-tab-pane active" data-pane="qc">
          <div class="qc-card">
            <div class="qc-row">
              <label class="qc-field">Profile:
                <select class="qc-select" id="qc-prof-select" style="max-width:210px"></select>
              </label>
              <label class="qc-field">Org:
                <input class="qc-input" type="text" id="qc-org" placeholder="(nếu có)" style="width:95px">
              </label>
              <button class="qc-btn primary" id="qc-run" style="margin-left:auto">▶ Chạy QC</button>
            </div>
            <div class="qc-row">
              <label class="qc-field"><input type="checkbox" id="qc-pcd" checked> Dùng dữ liệu LiDAR (tải PCD)</label>
              <label class="qc-field"><input type="checkbox" id="qc-interp"> Báo cả frame nội suy</label>
              <div style="margin-left:auto;display:flex;gap:5px">
                <button class="qc-btn sm" id="qc-exp-json" disabled>Xuất JSON</button>
                <button class="qc-btn sm" id="qc-exp-csv" disabled>Xuất CSV</button>
              </div>
            </div>
            <div id="qc-floating-status" role="status">Box lơ lửng · đang đọc profile</div>
            <div id="qc-floating-selection" hidden></div>
          </div>

          <div class="qc-metrics" id="qc-metrics" style="display:none">
            <div class="qc-metric"><div class="val" id="m-total-box">0</div><div class="lbl">Cuboid</div></div>
            <div class="qc-metric" id="m-err-box"><div class="val" id="m-total-err">0</div><div class="lbl">Tổng lỗi</div></div>
            <div class="qc-metric high"><div class="val" id="m-high">0</div><div class="lbl">Nghiêm trọng</div></div>
            <div class="qc-metric med"><div class="val" id="m-med">0</div><div class="lbl">Cảnh báo</div></div>
          </div>

          <div id="qc-filters" style="display:none">
            <div class="qc-row" style="justify-content:space-between;margin-bottom:8px">
              <div class="qc-seg" id="qc-frame-seg">
                <button class="active" data-fmode="all">Tất cả frame</button>
                <button data-fmode="current">Frame hiện tại</button>
              </div>
              <select class="qc-select" id="qc-frame-pick" style="width:135px"><option value="">Chọn frame…</option></select>
              <label class="qc-field"><input type="checkbox" id="qc-group-chk" checked> Nhóm theo frame</label>
            </div>
            <div class="qc-chips" id="qc-type-chips"></div>
          </div>

          <div id="qc-results">
            <div class="qc-empty">Chưa có kết quả. Bấm <b>▶ Chạy QC</b> để quét job đang mở.<br><small>Mẹo: ấn đúp vào bất kỳ lỗi nào để nhảy thẳng tới frame và inspect cuboid đó (không reload trang).</small></div>
          </div>
        </div>

        <!-- TAB 2: PROFILE MANAGER -->
        <div class="qc-tab-pane" data-pane="profile">
          <div class="qc-card">
            <div class="qc-row">
              <label class="qc-field">Đang chỉnh:
                <select class="qc-select" id="pe-select" style="max-width:190px"></select>
              </label>
              <button class="qc-btn sm" id="pe-new">+ Tạo mới</button>
              <button class="qc-btn sm" id="pe-dup">Nhân bản</button>
              <label class="qc-btn sm" style="margin:0">Nhập JSON
                <input type="file" id="pe-import" accept=".json" style="display:none">
              </label>
            </div>
            <div class="qc-row">
              <button class="qc-btn primary sm" id="pe-save">Lưu & áp dụng</button>
              <button class="qc-btn sm" id="pe-export">Xuất file JSON</button>
              <button class="qc-btn danger sm" id="pe-del" style="margin-left:auto">Xóa profile này</button>
            </div>
          </div>

          <div class="qc-card">
            <div class="qc-sec-title">1. Thông tin chung & Phạm vi nhóm</div>
            <div class="qc-grid2">
              <label class="qc-field">Tên profile: <input class="qc-input" id="pe-name" style="flex:1"></label>
              <label class="qc-field">Bước frame (s): <input class="qc-input" type="number" step="0.05" id="pe-dt" style="width:75px"></label>
            </div>
            <div class="qc-row" style="margin-top:6px">
              <label class="qc-field" style="width:100%">Mô tả: <input class="qc-input" id="pe-desc" style="flex:1"></label>
            </div>
            <div class="qc-row" style="margin-top:6px">
              <label class="qc-field"><input type="checkbox" id="pe-tax"> Kiểm tra đúng danh sách class (Taxonomy)</label>
              <label class="qc-field"><input type="checkbox" id="pe-range"> Kiểm tra giới hạn khoảng cách</label>
            </div>
            <div id="pe-groups" style="margin-top:6px"></div>
          </div>

          <div class="qc-card">
            <div class="qc-sec-title">
              <span>2. Danh sách Class & Bảng tham chiếu kích thước (m)</span>
              <button class="qc-btn sm" id="pe-add-cls">+ Thêm class</button>
            </div>
            <div style="overflow-x:auto">
              <table class="qc-table">
                <thead>
                  <tr>
                    <th>Class</th><th>Nhóm</th><th>Xe?</th><th>Tự do trục</th>
                    <th>L (min–max)</th><th>W (min–max)</th><th>H (min–max)</th>
                    <th>Điểm≥</th><th>Vmax</th><th></th>
                  </tr>
                </thead>
                <tbody id="pe-cls-body"></tbody>
              </table>
            </div>
          </div>

          <div class="qc-card">
            <div class="qc-sec-title">3. Ngưỡng các bộ kiểm tra</div>
            <div class="qc-grid2">
              <label class="qc-field"><input type="checkbox" id="pe-pts-on"> Kiểm điểm LiDAR</label>
              <label class="qc-field"><input type="checkbox" id="pe-pts-occ"> Bỏ qua khi occluded</label>
              <label class="qc-field">KC tham chiếu (m): <input class="qc-input" type="number" id="pe-pts-ref" style="width:65px"></label>
              <label class="qc-field">Điểm sàn tối thiểu: <input class="qc-input" type="number" id="pe-pts-floor" style="width:65px"></label>

              <label class="qc-field"><input type="checkbox" id="pe-floating-on"> Kiểm box lơ lửng</label>
              <label class="qc-field">Khoảng hở tối đa (m): <input class="qc-input" type="number" min="0" step="0.01" id="pe-floating-gap" style="width:65px"></label>

              <label class="qc-field"><input type="checkbox" id="pe-size-on"> Kiểm kích thước</label>
              <label class="qc-field"><input type="checkbox" id="pe-cons-on"> Khóa kích thước track</label>
              <label class="qc-field">Lệch track tối đa (%): <input class="qc-input" type="number" id="pe-cons-dev" style="width:65px"></label>
              <label class="qc-field">Ngưỡng nghiêm trọng (%): <input class="qc-input" type="number" id="pe-size-high" style="width:65px"></label>

              <label class="qc-field"><input type="checkbox" id="pe-ov-on"> Kiểm chồng nhau</label>
              <label class="qc-field">IoU tối đa: <input class="qc-input" type="number" step="0.01" id="pe-ov-max" style="width:65px"></label>
              <label class="qc-field qc-overlap-pairs">Cặp cho phép chồng (vd <code>pedestrian+bicycle, ...</code>):
                <input class="qc-input" id="pe-ov-allow">
              </label>

              <label class="qc-field"><input type="checkbox" id="pe-hd-on"> Kiểm hướng & Yaw</label>
              <label class="qc-field"><input type="checkbox" id="pe-hd-veh"> Chỉ kiểm cho xe</label>
              <label class="qc-field">Trục đầu xe (mũi tên đỏ):
                <select class="qc-select" id="pe-hd-axis"><option>+x</option><option>-x</option><option>+y</option><option>-y</option></select>
              </label>
              <label class="qc-field">Bù chuyển động ego:
                <select class="qc-select" id="pe-hd-ego"><option value="median">median</option><option value="none">none</option></select>
              </label>
              <label class="qc-field">Vận tốc tối thiểu (m/s): <input class="qc-input" type="number" step="0.1" id="pe-hd-spd" style="width:65px"></label>
              <label class="qc-field">Góc ngược chiều (°): <input class="qc-input" type="number" id="pe-hd-rev" style="width:65px"></label>
              <label class="qc-field">Góc đảo đột ngột (°): <input class="qc-input" type="number" id="pe-hd-flip" style="width:65px"></label>
              <label class="qc-field">Yaw nhảy tối đa (°/s): <input class="qc-input" type="number" id="pe-hd-rate" style="width:65px"></label>

              <label class="qc-field"><input type="checkbox" id="pe-traj-on"> Kiểm vận tốc quỹ đạo</label>
              <label class="qc-field"><input type="checkbox" id="pe-attr-on"> Kiểm thuộc tính & Track ID</label>
              <label class="qc-field">Occluded tối đa (frame): <input class="qc-input" type="number" id="pe-attr-occ" style="width:65px"></label>
              <label class="qc-field"><input type="checkbox" id="pe-attr-both"> Cấm occluded + outside</label>
              <label class="qc-field" style="grid-column:1/-1"><input type="checkbox" id="pe-attr-reuse"> Cấm tái sử dụng track_id sau khi outside</label>
            </div>
          </div>
        </div>

        <!-- TAB 3: HELP -->
        <div class="qc-tab-pane" data-pane="help">
          <div class="qc-card">
            <div class="qc-sec-title">Cách sử dụng nhanh</div>
            <ul class="qc-help-list">
              <li><b>Ấn đúp</b> vào một thẻ lỗi (hoặc bấm nút <b>Soi 3D</b>) để tự động chuyển đúng frame và kích hoạt/inspect cuboid ngay trong CVAT 3D (mở khung Top/Side/Front, <b>không tải lại trang</b>).</li>
              <li><b>Lọc theo frame:</b> chuyển giữa <i>Tất cả frame</i>, <i>Frame hiện tại</i>, hoặc chọn riêng từng frame có lỗi.</li>
              <li><b>Box lơ lửng</b> cần bật <i>Dùng dữ liệu LiDAR</i>. Bật hoặc chỉnh ngưỡng của phép kiểm tra trong <i>Quản lý Profile → Ngưỡng các bộ kiểm tra</i>.</li>
              <li><b>Quản lý Profile:</b> tạo/chỉnh sửa quy tắc trực tiếp bằng biểu mẫu, lưu vào trình duyệt, hoặc <b>Xuất file JSON</b> để dùng chung cho công cụ benchmark Python (<code>--rules file.json</code>).</li>
              <li><b>Lưu ý an toàn:</b> extension chỉ gọi <code>GET</code> tới API của chính trang CVAT, không tự sửa dữ liệu và không gửi dữ liệu ra ngoài.</li>
            </ul>
          </div>
          <div class="qc-card" id="qc-assumptions-card">
            <div class="qc-sec-title">Ghi chú & Giả định của profile hiện tại</div>
            <ul class="qc-help-list" id="qc-assumptions-list"></ul>
          </div>
        </div>
      </div>
    </div>
    <button id="qc-fab" title="Mở bảng QC cuboid 3D">
      <span class="qc-fab-dot"></span>
      <span>QC 3D</span>
      <span class="qc-fab-badge" id="qc-fab-count" style="display:none">0</span>
    </button>
  `;
  document.body.appendChild(root);

  const $ = (sel) => root.querySelector(sel);
  const $$ = (sel) => Array.from(root.querySelectorAll(sel));

  function setStatus(text, kind) {
    $('#qc-status-text').textContent = text;
    const bar = $('#qc-status');
    bar.className = 'qc-statusbar' + (kind ? ' ' + kind : '');
  }

  function renderFloatingStatus(profile, stats, snapshot) {
    const status = $('#qc-floating-status');
    const selection = $('#qc-floating-selection');
    selection.hidden = true;
    if (!profile) {
      status.textContent = 'Box lơ lửng · chưa nạp được profile';
      return;
    }
    const settings = QC.floatingSettings(profile);
    if (!settings.enabled) {
      status.textContent = 'Box lơ lửng · tắt trong profile';
      return;
    }
    if (!stats) {
      status.textContent = $('#qc-pcd').checked
        ? `Box lơ lửng · đang bật, ngưỡng ${settings.max_gap_m} m · chờ chạy QC`
        : 'Box lơ lửng · bật Dùng dữ liệu LiDAR để kiểm tra';
      return;
    }
    const noGround = stats.total - stats.checked - stats.missingPcd;
    const warningCount = document.createElement('span');
    warningCount.id = 'qc-floating-warning-count';
    const notes = [];
    if (stats.missingPcd) notes.push(` · ${stats.missingPcd} box thiếu dữ liệu LiDAR`);
    if (noGround) notes.push(` · ${noGround} box chưa đủ điểm nền tin cậy`);
    status.replaceChildren(`Box lơ lửng · đã kiểm ${stats.checked}/${stats.total} box · `, warningCount, ...notes);

    selection.hidden = false;
    if (!snapshot) {
      selection.textContent = 'Đang đọc bản đã lưu. Nếu vừa nâng box, hãy Save trong CVAT rồi chạy lại.';
      return;
    }
    const measured = stats.selected;
    if (!measured) {
      selection.textContent = `Đã đọc vị trí hiện tại trên frame ${snapshot.frame}. Chọn box trên canvas rồi chạy QC để xem riêng box đó.`;
      return;
    }
    const reasons = {
      'missing-pcd': 'chưa tải được điểm LiDAR',
      'no-ground': 'chưa đủ điểm để ước lượng mặt phẳng đường tin cậy',
      'invalid-box': 'tọa độ hoặc kích thước box không hợp lệ',
      interpolated: 'frame nội suy. Bật Báo cả frame nội suy nếu cần kiểm frame này',
    };
    const detail = measured.reason
      ? reasons[measured.reason]
      : `khoảng hở nhỏ nhất ở 4 góc đáy ${measured.gap.toFixed(2)} m (ngưỡng ${settings.max_gap_m} m)`;
    selection.textContent = `Box #${measured.id} · frame ${measured.frame} · ${detail}.`;
  }

  // ---------------- điều hướng panel & tabs
  const panel = $('#qc-panel');
  $('#qc-fab').onclick = () => panel.classList.toggle('open');
  $('#qc-close').onclick = () => panel.classList.remove('open');

  const resizeGrip = $('#qc-resize');
  let resizeStart = null;
  resizeGrip.onpointerdown = (event) => {
    if (resizeStart || !event.isPrimary || event.button !== 0) return;
    const { width, height } = panel.getBoundingClientRect();
    resizeStart = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, width, height };
    resizeGrip.setPointerCapture(event.pointerId);
    event.preventDefault();
  };
  resizeGrip.onpointermove = (event) => {
    if (event.pointerId !== resizeStart?.pointerId) return;
    const width = Math.max(0, resizeStart.width + resizeStart.x - event.clientX);
    const height = Math.max(0, resizeStart.height + resizeStart.y - event.clientY);
    panel.style.width = `${width}px`;
    panel.style.height = `${height}px`;
  };
  resizeGrip.onlostpointercapture = () => { resizeStart = null; };

  $$('.qc-tab').forEach((btn) => {
    btn.onclick = () => {
      $$('.qc-tab').forEach((b) => b.classList.toggle('active', b === btn));
      $$('.qc-tab-pane').forEach((p) => p.classList.toggle('active', p.dataset.pane === btn.dataset.tab));
      if (btn.dataset.tab === 'profile') loadDraftIntoEditor(state.activeName);
      if (btn.dataset.tab === 'help') renderAssumptions();
    };
  });

  // ---------------- API CVAT (chỉ đọc)
  const orgFromUrl = () => new URL(location.href).searchParams.get('org');
  $('#qc-org').value = orgFromUrl() || localStorage.getItem('qc_org') || '';

  async function apiGet(path, params, asBuffer) {
    const u = new URL(path, location.origin);
    Object.entries(params || {}).forEach(([k, v]) => u.searchParams.set(k, v));
    const org = $('#qc-org').value.trim();
    if (org) { u.searchParams.set('org', org); localStorage.setItem('qc_org', org); }
    for (let i = 0; i < 30; i++) {
      const r = await fetch(u, { credentials: 'same-origin' });
      if (r.status === 202) { await new Promise((s) => setTimeout(s, 2000)); continue; }
      if (!r.ok) throw new Error(`${r.status} ${u.pathname}`);
      return asBuffer ? r.arrayBuffer() : r.json();
    }
    throw new Error('Server chưa chuẩn bị xong dữ liệu');
  }
  async function labelsOf(id) {
    const out = {}; let page = 1;
    for (;;) {
      const d = await apiGet('/api/labels', { job_id: id, page, page_size: 100 });
      d.results.forEach((l) => (out[l.id] = l.name));
      if (!d.next) return out;
      page++;
    }
  }
  async function loadPoints(id, meta, frames) {
    const { start_frame: start, stop_frame: stop, chunk_size: size } = meta;
    const endpoint = `/api/jobs/${id}/data`;
    const pbf = {};
    let firstError = '';
    function store(frame, data) {
      const pts = QC.parsePcd(data);
      if (!pts.length) throw new Error('PCD không có điểm hợp lệ');
      pbf[frame] = pts;
    }

    // Ghép theo vị trí trong chunk chỉ khi metadata cho biết các frame liền nhau.
    if (Number.isInteger(size) && size > 0 && Number.isInteger(start) && Number.isInteger(stop) &&
        meta.included_frames == null && !meta.deleted_frames?.length &&
        (!meta.frame_filter || /^step\s*=\s*1$/.test(meta.frame_filter.trim()))) {
      const chunks = new Map();
      for (const frame of frames) {
        if (frame < start || frame > stop) continue;
        const idx = Math.floor((frame - start) / size);
        if (!chunks.has(idx)) chunks.set(idx, []);
        chunks.get(idx).push(frame);
      }
      for (const [idx, requested] of chunks) {
        setStatus(`Đang tải dữ liệu LiDAR (chunk ${idx + 1})…`);
        try {
          const bytes = await apiGet(endpoint, { type: 'chunk', quality: 'compressed', index: idx }, true);
          const files = (await QC.readZip(bytes)).filter((f) => /\.pcd$/i.test(f.name));
          const first = start + idx * size;
          if (files.length !== Math.min(size, stop - first + 1)) continue;
          for (const frame of requested) {
            try { store(frame, files[frame - first].data); } catch (_) { /* thử tải riêng frame này */ }
          }
        } catch (_) { /* thử tải riêng các frame của chunk này */ }
      }
    }

    for (const frame of frames) {
      if (pbf[frame]) continue;
      setStatus(`Đang tải dữ liệu LiDAR frame ${frame}…`);
      try {
        store(frame, await apiGet(endpoint, { type: 'frame', quality: 'original', number: frame }, true));
      } catch (e) {
        if (!firstError) firstError = `frame ${frame}: ${e.message}`;
      }
    }
    return { pbf, firstError };
  }

  // ---------------- chạy QC
  $('#qc-pcd').onchange = () => renderFloatingStatus(getActiveProfile());
  $('#qc-run').onclick = async () => {
    const button = $('#qc-run');
    button.disabled = true;
    try {
      const m = location.pathname.match(/jobs\/(\d+)/);
      if (!m) throw new Error('Hãy mở trang một job CVAT (URL có /jobs/<id>)');
      state.jobId = +m[1];
      const baseProf = clone(getActiveProfile());
      baseProf.report_interpolated = $('#qc-interp').checked;
      renderFloatingStatus(baseProf);

      setStatus('Đang tải annotation & nhãn…');
      const useFloating = QC.floatingSettings(baseProf).enabled;
      const [job, ann, labels, meta, cvatSt] = await Promise.all([
        apiGet(`/api/jobs/${state.jobId}`),
        apiGet(`/api/jobs/${state.jobId}/annotations`),
        labelsOf(state.jobId),
        apiGet(`/api/jobs/${state.jobId}/data/meta`),
        useFloating ? bridge('GET_FRAME_CUBOIDS', { jobId: state.jobId }) : bridge('GET_STATE'),
      ]);
      if (cvatSt && cvatSt.ok) state.currentCvatFrame = cvatSt.frame;

      const boxes = QC.loadAnnotations(ann, labels, job.stop_frame);
      const snapshot = cvatSt?.ok && Array.isArray(cvatSt.cuboids) ? cvatSt : null;
      const floatingBoxes = QC.withLiveFrame(boxes, snapshot);
      state.boxesCount = Math.max(boxes.length, floatingBoxes.length);
      let pbf = null, warn = '';
      if ($('#qc-pcd').checked && state.boxesCount > 0) {
        const candidates = snapshot ? boxes.concat(floatingBoxes) : boxes;
        const frames = [...new Set(candidates.filter((b) => baseProf.report_interpolated || !b.interpolated).map((b) => b.frame))];
        const data = await loadPoints(state.jobId, meta, frames);
        pbf = data.pbf;
        if (data.firstError) warn = ` (thiếu PCD ở ${data.firstError})`;
      }
      state.withPts = !!pbf && Object.keys(pbf).length > 0;
      const floating = { selectedClientId: snapshot?.selectedClientId };
      state.issues = QC.runChecks(boxes, QC.makeRules(baseProf), pbf, ann, labels, { floating, floatingBoxes });
      state.dismissedCount = 0;
      renderFloatingStatus(baseProf, floating, snapshot);
      state.filterType = 'all';
      state.selectedFrame = '';
      updateResultControls();
      renderResults();
      setStatus(
        state.boxesCount === 0
          ? `Job #${state.jobId} chưa có cuboid nào.`
          : `Đã kiểm tra ${state.boxesCount} cuboid (profile '${baseProf.profile}')${warn}`,
        state.issues.length ? '' : 'ok',
      );
    } catch (e) {
      setStatus('Lỗi: ' + e.message, 'err');
      console.error('[QC]', e);
    } finally {
      button.disabled = false;
    }
  };

  function updateResultControls() {
    const n = state.issues.length;
    const fab = $('#qc-fab');
    const badge = $('#qc-fab-count');
    fab.classList.toggle('has-err', n > 0);
    badge.style.display = n > 0 ? 'inline-block' : 'none';
    badge.textContent = String(n);
    $('#qc-exp-json').disabled = state.jobId == null;
    $('#qc-exp-csv').disabled = state.jobId == null;
    const floatingCount = $('#qc-floating-warning-count');
    if (floatingCount) {
      const warnings = state.issues.filter((item) => item.type === 'floating_box').length;
      floatingCount.textContent = `${warnings} cảnh báo`;
    }
  }

  function dismissIssue(item) {
    const index = state.issues.indexOf(item);
    if (index < 0) return;
    const body = $('.qc-body');
    const scrollTop = body.scrollTop;
    const collapsedFrames = new Set(
      $$('#qc-results .qc-frame-group.collapsed').map((group) => group.dataset.frame),
    );

    state.issues.splice(index, 1);
    state.dismissedCount++;
    if (!state.issues.some((issue) => issue.type === state.filterType)) state.filterType = 'all';
    if (state.selectedFrame !== '' && !state.issues.some((issue) => issue.frame === Number(state.selectedFrame))) {
      state.selectedFrame = '';
    }
    updateResultControls();
    renderResults();

    $$('#qc-results .qc-frame-group').forEach((group) => {
      group.classList.toggle('collapsed', collapsedFrames.has(group.dataset.frame));
    });
    body.scrollTop = scrollTop;
    setStatus(`Đã bỏ qua lỗi ở frame ${item.frame} trong lượt QC này.`, 'ok');
  }

  // ---------------- lọc & hiển thị kết quả
  function getFilteredIssues() {
    let list = state.issues;
    if (state.frameMode === 'current' && state.currentCvatFrame != null) {
      list = list.filter((i) => i.frame === state.currentCvatFrame);
    } else if (state.selectedFrame !== '') {
      list = list.filter((i) => i.frame === Number(state.selectedFrame));
    }
    if (state.filterType !== 'all') list = list.filter((i) => i.type === state.filterType);
    if (state.filterSev !== 'all') list = list.filter((i) => i.severity === state.filterSev);
    return list;
  }

  function renderResults() {
    const all = state.issues;
    $('#qc-metrics').style.display = 'grid';
    $('#qc-filters').style.display = all.length ? 'block' : 'none';

    const nHigh = all.filter((i) => i.severity === 'high').length;
    const nMed = all.filter((i) => i.severity === 'medium').length;
    $('#m-total-box').textContent = state.boxesCount;
    $('#m-total-err').textContent = all.length;
    $('#m-high').textContent = nHigh;
    $('#m-med').textContent = nMed;
    $('#m-err-box').className = 'qc-metric ' + (all.length === 0 ? 'ok' : nHigh > 0 ? 'high' : 'med');

    // Frame picker
    const frameCounts = new Map();
    all.forEach((i) => frameCounts.set(i.frame, (frameCounts.get(i.frame) || 0) + 1));
    const pick = $('#qc-frame-pick');
    const curPick = state.selectedFrame;
    pick.innerHTML = '<option value="">Tất cả frame có lỗi</option>' +
      [...frameCounts.keys()].sort((a, b) => a - b)
        .map((f) => `<option value="${f}" ${String(f) === String(curPick) ? 'selected' : ''}>Frame ${f} (${frameCounts.get(f)} lỗi)</option>`)
        .join('');

    // Type chips
    const typeCounts = {};
    all.forEach((i) => (typeCounts[i.type] = (typeCounts[i.type] || 0) + 1));
    const chips = $('#qc-type-chips');
    chips.innerHTML = `<button class="qc-chip ${state.filterType === 'all' ? 'active' : ''}" data-type="all">Tất cả (${all.length})</button>` +
      Object.entries(typeCounts).map(([t, cnt]) => {
        const meta = QC.ISSUE_META[t] || { label: t, color: '#64748b' };
        return `<button class="qc-chip ${state.filterType === t ? 'active' : ''}" data-type="${t}"><span class="dot" style="background:${meta.color}"></span>${esc(meta.label)} (${cnt})</button>`;
      }).join('');
    chips.querySelectorAll('.qc-chip').forEach((btn) => {
      btn.onclick = () => { state.filterType = btn.dataset.type; renderResults(); };
    });

    const filtered = getFilteredIssues();
    const box = $('#qc-results');
    if (all.length === 0) {
      box.innerHTML = state.dismissedCount
        ? `<div class="qc-empty">Đã bỏ qua ${state.dismissedCount} lỗi. Danh sách lượt QC này đã trống.</div>`
        : `<div class="qc-empty"><b>Không phát hiện lỗi nào</b> trong ${state.boxesCount} cuboid (đếm điểm LiDAR: ${state.withPts ? 'có' : 'không'}).</div>`;
      return;
    }
    if (filtered.length === 0) {
      box.innerHTML = `<div class="qc-empty">Không có lỗi khớp bộ lọc hiện tại${state.frameMode === 'current' && state.currentCvatFrame != null ? ` (Frame ${state.currentCvatFrame})` : ''}.</div>`;
      return;
    }

    const issueHtml = (i, idx) => {
      const meta = QC.ISSUE_META[i.type] || { label: i.type, color: '#64748b', hint: '' };
      const sevLabel = i.severity === 'high' ? 'Nghiêm trọng' : i.severity === 'medium' ? 'Cảnh báo' : 'Lưu ý';
      const boxId = i.shape_id < 0 && Number.isInteger(i.details?.client_id)
        ? `Box CVAT #${i.details.client_id}` : `Shape #${i.shape_id}`;
      const idTxt = i.track_id != null ? `Track #${i.track_id} · ${boxId}` : boxId;
      return `
        <div class="qc-issue sev-${i.severity}" data-idx="${idx}" title="Ấn đúp để nhảy tới Frame ${i.frame} và inspect cuboid này trong CVAT">
          <div class="qc-issue-top">
            <div class="qc-badges">
              <span class="qc-badge" style="background:${meta.color}">${esc(meta.label)}</span>
              <span class="qc-badge cls">${esc(i.label)}</span>
              <span class="qc-badge id">${esc(idTxt)}</span>
            </div>
            <div class="qc-issue-toolbar">
              <span class="qc-badge sev-${i.severity}">${sevLabel}</span>
              <div class="qc-issue-actions">
                <button type="button" class="qc-btn sm qc-inspect-btn" title="Inspect cuboid ở Frame ${i.frame}">Soi 3D</button>
                <button type="button" class="qc-btn sm qc-dismiss-btn" title="Ẩn thẻ lỗi trong lượt QC này">Bỏ qua lỗi</button>
              </div>
            </div>
          </div>
          <div class="qc-issue-msg">${esc(i.message)}</div>
          ${meta.hint ? `<div class="qc-issue-hint">Gợi ý: ${esc(meta.hint)}</div>` : ''}
        </div>`;
    };

    if (state.groupByFrame) {
      const byFrame = new Map();
      filtered.forEach((item, idx) => {
        if (!byFrame.has(item.frame)) byFrame.set(item.frame, []);
        byFrame.get(item.frame).push({ item, idx });
      });
      box.innerHTML = [...byFrame.entries()].sort((a, b) => a[0] - b[0]).map(([f, arr]) => {
        const hi = arr.filter((x) => x.item.severity === 'high').length;
        return `
          <div class="qc-frame-group" data-frame="${f}">
            <div class="qc-frame-head">
              <span>▾ Frame ${f}</span>
              <span style="font-weight:600;color:${hi ? '#dc2626' : '#475569'}">${arr.length} lỗi${hi ? ` (${hi} nghiêm trọng)` : ''}</span>
            </div>
            <div class="qc-frame-body">${arr.map((x) => issueHtml(x.item, x.idx)).join('')}</div>
          </div>`;
      }).join('');
      box.querySelectorAll('.qc-frame-head').forEach((h) => {
        h.onclick = () => h.parentElement.classList.toggle('collapsed');
      });
    } else {
      box.innerHTML = filtered.map((item, idx) => issueHtml(item, idx)).join('');
    }

    // Bind double-click trên thẻ lỗi & click trên nút Soi 3D (KHÔNG reload trang!)
    const triggerInspect = async (item) => {
      setStatus(`Đang chuyển tới Frame ${item.frame} & inspect #${item.track_id ?? item.shape_id}…`);
      const res = await bridge('INSPECT', {
        frame: item.frame, shapeId: item.shape_id, trackId: item.track_id, clientId: item.details?.client_id,
      });
      if (res && res.ok) {
        state.currentCvatFrame = item.frame;
        $('#qc-frame-now').textContent = `Frame: ${item.frame}`;
        setStatus(res.message || `Đã mở Frame ${item.frame}`, res.focused ? 'ok' : '');
      } else {
        setStatus((res && res.message) || 'Không điều khiển được CVAT (hãy kiểm tra lại trang job)', 'err');
      }
    };
    box.querySelectorAll('.qc-issue').forEach((el) => {
      const item = filtered[Number(el.dataset.idx)];
      el.ondblclick = (e) => {
        if (e.target.closest('.qc-issue-actions')) return;
        e.preventDefault();
        triggerInspect(item);
      };
      el.querySelector('.qc-inspect-btn').onclick = () => triggerInspect(item);
      el.querySelector('.qc-dismiss-btn').onclick = () => dismissIssue(item);
    });
  }

  // Frame filter controls
  $$('#qc-frame-seg button').forEach((btn) => {
    btn.onclick = async () => {
      $$('#qc-frame-seg button').forEach((b) => b.classList.toggle('active', b === btn));
      state.frameMode = btn.dataset.fmode;
      state.selectedFrame = '';
      if (state.frameMode === 'current') {
        const st = await bridge('GET_STATE');
        if (st && st.ok && st.frame != null) {
          state.currentCvatFrame = st.frame;
          $('#qc-frame-now').textContent = `Frame: ${st.frame}`;
        }
      }
      renderResults();
    };
  });
  $('#qc-frame-pick').onchange = (e) => {
    state.selectedFrame = e.target.value;
    if (state.selectedFrame !== '') {
      state.frameMode = 'all';
      $$('#qc-frame-seg button').forEach((b) => b.classList.toggle('active', b.dataset.fmode === 'all'));
    }
    renderResults();
  };
  $('#qc-group-chk').onchange = (e) => { state.groupByFrame = e.target.checked; renderResults(); };

  // Theo dõi frame hiện tại khi người dùng lướt frame trên CVAT
  setInterval(async () => {
    if (!$('#qc-panel').classList.contains('open')) return;
    const st = await bridge('GET_STATE');
    if (st && st.ok && st.frame != null && st.frame !== state.currentCvatFrame) {
      state.currentCvatFrame = st.frame;
      $('#qc-frame-now').textContent = `Frame: ${st.frame}`;
      if (state.frameMode === 'current' && state.issues.length) renderResults();
    }
  }, 1200);

  // Xuất báo cáo JSON / CSV
  const downloadFile = (name, text, type) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('#qc-exp-json').onclick = () => downloadFile(
    `qc_job${state.jobId}_${state.activeName}.json`,
    JSON.stringify({ job: state.jobId, profile: state.activeName, total_cuboids: state.boxesCount, issues: state.issues }, null, 2),
    'application/json',
  );
  $('#qc-exp-csv').onclick = () => {
    const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
    const rows = [['frame', 'shape_id', 'track_id', 'class', 'type', 'severity', 'message'].join(',')]
      .concat(state.issues.map((i) => [i.frame, i.shape_id, i.track_id ?? '', q(i.label), i.type, i.severity, q(i.message)].join(',')));
    downloadFile(`qc_job${state.jobId}_${state.activeName}.csv`, '\ufeff' + rows.join('\n'), 'text/csv');
  };

  // ---------------- QUẢN LÝ & SOẠN THẢO PROFILE
  function refreshProfileSelectors() {
    const all = allProfiles();
    const names = Object.keys(all);
    if (!all[state.activeName]) state.activeName = names[0];
    const opts = names.map((n) => `<option value="${esc(n)}">${esc(n)}${state.customs[n] ? ' ★' : ''}</option>`).join('');
    $('#qc-prof-select').innerHTML = opts;
    $('#qc-prof-select').value = state.activeName;
    $('#pe-select').innerHTML = opts;
    $('#pe-select').value = state.activeName;
    $('#qc-active-pill').textContent = state.activeName;
    localStorage.setItem(ACTIVE_KEY, state.activeName);
    renderFloatingStatus(all[state.activeName]);
  }

  $('#qc-prof-select').onchange = (e) => {
    state.activeName = e.target.value;
    $('#qc-active-pill').textContent = state.activeName;
    localStorage.setItem(ACTIVE_KEY, state.activeName);
    renderFloatingStatus(getActiveProfile());
    renderAssumptions();
  };

  function renderAssumptions() {
    const p = getActiveProfile() || {};
    const ul = $('#qc-assumptions-list');
    const items = p.assumptions || ['Profile này không có ghi chú giả định riêng.'];
    ul.innerHTML = items.map((t) => `<li>${esc(t)}</li>`).join('');
  }

  function loadDraftIntoEditor(name) {
    const p = allProfiles()[name] || getActiveProfile();
    state.draft = clone(p);
    // Chuẩn hóa các trường tùy chọn để form luôn đầy đủ
    state.draft.groups = state.draft.groups || {
      vehicle: { label: 'Vehicle', max_range_m: 50, size_tolerance: 0.05 },
      vru: { label: 'Vulnerable road user', max_range_m: 40, size_tolerance: 0.10 },
      static: { label: 'Static object', max_range_m: 30, size_tolerance: 0.10 },
    };
    state.draft.taxonomy = state.draft.taxonomy || { enabled: false };
    state.draft.range = state.draft.range || { enabled: false };
    state.draft.size_consistency = state.draft.size_consistency || { enabled: false, max_deviation: 0.05 };
    state.draft.trajectory = state.draft.trajectory || { enabled: false };
    state.draft.attributes = state.draft.attributes || { enabled: false, max_occluded_frames: 6, forbid_occluded_and_outside: true, forbid_track_reuse: true };

    $('#pe-select').value = name;
    $('#pe-del').disabled = !state.customs[name];
    $('#pe-name').value = state.draft.profile || '';
    $('#pe-desc').value = state.draft.description || '';
    $('#pe-dt').value = state.draft.dt_seconds ?? 0.5;
    $('#pe-tax').checked = !!state.draft.taxonomy.enabled;
    $('#pe-range').checked = !!state.draft.range.enabled;

    // Groups
    const gBox = $('#pe-groups');
    gBox.innerHTML = Object.entries(state.draft.groups).map(([gk, gv]) => `
      <div class="qc-row" data-gk="${esc(gk)}">
        <b style="width:72px">${esc(gk)}</b>
        <label class="qc-field">Phạm vi (m): <input class="qc-input pe-g-range" type="number" value="${gv.max_range_m ?? 50}" style="width:65px"></label>
        <label class="qc-field">Sai số kích thước (%): <input class="qc-input pe-g-tol" type="number" value="${Math.round((gv.size_tolerance ?? 0) * 100)}" style="width:60px"></label>
      </div>`).join('');

    renderClassTable();

    const d = state.draft;
    $('#pe-pts-on').checked = d.points.enabled !== false;
    $('#pe-pts-occ').checked = !!d.points.skip_occluded;
    $('#pe-pts-ref').value = d.points.ref_distance ?? 20;
    $('#pe-pts-floor').value = d.points.min_floor ?? 1;

    const floating = QC.floatingSettings(d);
    $('#pe-floating-on').checked = floating.enabled;
    $('#pe-floating-gap').value = floating.max_gap_m;

    $('#pe-size-on').checked = d.size.enabled !== false;
    $('#pe-cons-on').checked = !!d.size_consistency.enabled;
    $('#pe-cons-dev').value = Math.round((d.size_consistency.max_deviation ?? 0.05) * 100);
    $('#pe-size-high').value = Math.round((d.size.high_if_off_by ?? 0.5) * 100);

    $('#pe-ov-on').checked = d.overlap.enabled !== false;
    $('#pe-ov-max').value = d.overlap.max_iou ?? 0.05;
    $('#pe-ov-allow').value = (d.overlap.allowed_pairs || []).map((p) => p.join('+')).join(', ');

    $('#pe-hd-on').checked = d.heading.enabled !== false;
    $('#pe-hd-veh').checked = d.heading.vehicle_only !== false;
    $('#pe-hd-axis').value = d.heading.front_axis || '+x';
    $('#pe-hd-ego').value = d.heading.ego_motion || 'median';
    $('#pe-hd-spd').value = d.heading.min_speed_mps ?? 1.0;
    $('#pe-hd-rev').value = d.heading.reverse_angle_deg ?? 135;
    $('#pe-hd-flip').value = d.heading.flip_angle_deg ?? 150;
    $('#pe-hd-rate').value = d.heading.max_yaw_rate_deg_s ?? 120;

    $('#pe-traj-on').checked = !!d.trajectory.enabled;
    $('#pe-attr-on').checked = !!d.attributes.enabled;
    $('#pe-attr-occ').value = d.attributes.max_occluded_frames ?? 6;
    $('#pe-attr-both').checked = d.attributes.forbid_occluded_and_outside !== false;
    $('#pe-attr-reuse').checked = d.attributes.forbid_track_reuse !== false;
  }

  function renderClassTable() {
    const gKeys = Object.keys(state.draft.groups || {});
    const tb = $('#pe-cls-body');
    tb.innerHTML = Object.entries(state.draft.classes).map(([k, c]) => `
      <tr data-cls="${esc(k)}">
        <td><input class="qc-input c-name" type="text" value="${esc(k)}"></td>
        <td><select class="qc-select c-grp">${gKeys.map((g) => `<option value="${esc(g)}" ${c.group === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></td>
        <td><input type="checkbox" class="c-veh" ${c.is_vehicle ? 'checked' : ''}></td>
        <td><input type="checkbox" class="c-af" ${c.axis_free ? 'checked' : ''}></td>
        <td style="white-space:nowrap"><input class="qc-input c-l0" type="number" step="0.1" value="${c.size.length[0]}">–<input class="qc-input c-l1" type="number" step="0.1" value="${c.size.length[1]}"></td>
        <td style="white-space:nowrap"><input class="qc-input c-w0" type="number" step="0.1" value="${c.size.width[0]}">–<input class="qc-input c-w1" type="number" step="0.1" value="${c.size.width[1]}"></td>
        <td style="white-space:nowrap"><input class="qc-input c-h0" type="number" step="0.1" value="${c.size.height[0]}">–<input class="qc-input c-h1" type="number" step="0.1" value="${c.size.height[1]}"></td>
        <td><input class="qc-input c-pts" type="number" value="${c.min_points ?? 5}"></td>
        <td><input class="qc-input c-spd" type="number" step="0.5" value="${c.max_speed_mps ?? 30}"></td>
        <td><button class="qc-btn sm danger c-del" title="Xóa class">×</button></td>
      </tr>`).join('');
    tb.querySelectorAll('.c-del').forEach((btn) => {
      btn.onclick = () => {
        btn.closest('tr').remove();
      };
    });
  }

  function readDraftFromEditor() {
    const out = clone(state.draft);
    out.profile = $('#pe-name').value.trim();
    out.description = $('#pe-desc').value.trim();
    out.dt_seconds = Number($('#pe-dt').value) || 0.5;
    out.taxonomy = { enabled: $('#pe-tax').checked };
    out.range = { enabled: $('#pe-range').checked };

    out.groups = {};
    $$('#pe-groups [data-gk]').forEach((row) => {
      const gk = row.dataset.gk;
      out.groups[gk] = {
        label: (state.draft.groups[gk] && state.draft.groups[gk].label) || gk,
        max_range_m: Number(row.querySelector('.pe-g-range').value),
        size_tolerance: Number(row.querySelector('.pe-g-tol').value) / 100,
      };
    });

    out.classes = {};
    $$('#pe-cls-body tr').forEach((tr) => {
      const name = tr.querySelector('.c-name').value.trim().toLowerCase().replace(/\s+/g, '_');
      if (!name) return;
      const old = state.draft.classes[tr.dataset.cls] || {};
      out.classes[name] = {
        aliases: old.aliases && old.aliases.includes(name) ? old.aliases : [name],
        group: tr.querySelector('.c-grp').value,
        is_vehicle: tr.querySelector('.c-veh').checked,
        axis_free: tr.querySelector('.c-af').checked,
        size: {
          length: [Number(tr.querySelector('.c-l0').value), Number(tr.querySelector('.c-l1').value)],
          width: [Number(tr.querySelector('.c-w0').value), Number(tr.querySelector('.c-w1').value)],
          height: [Number(tr.querySelector('.c-h0').value), Number(tr.querySelector('.c-h1').value)],
        },
        min_points: Number(tr.querySelector('.c-pts').value) || 1,
        max_speed_mps: Number(tr.querySelector('.c-spd').value) || 30,
      };
    });

    out.points = {
      enabled: $('#pe-pts-on').checked,
      ref_distance: Number($('#pe-pts-ref').value) || 20,
      min_floor: Number($('#pe-pts-floor').value) || 1,
      skip_occluded: $('#pe-pts-occ').checked,
    };
    out.floating = {
      enabled: $('#pe-floating-on').checked,
      max_gap_m: $('#pe-floating-gap').valueAsNumber,
    };
    out.size = {
      enabled: $('#pe-size-on').checked,
      min_dim: (state.draft.size && state.draft.size.min_dim) || 0.05,
      high_if_off_by: (Number($('#pe-size-high').value) || 50) / 100,
    };
    out.size_consistency = {
      enabled: $('#pe-cons-on').checked,
      max_deviation: (Number($('#pe-cons-dev').value) || 5) / 100,
    };
    const pairsRaw = $('#pe-ov-allow').value.split(',').map((s) => s.trim()).filter(Boolean);
    out.overlap = {
      enabled: $('#pe-ov-on').checked,
      max_iou: Number($('#pe-ov-max').value),
      high_iou: (state.draft.overlap && state.draft.overlap.high_iou) || 0.5,
      allowed_pairs: pairsRaw.map((p) => p.split('+').map((x) => x.trim()).filter(Boolean)).filter((p) => p.length === 2),
    };
    out.heading = {
      enabled: $('#pe-hd-on').checked,
      front_axis: $('#pe-hd-axis').value,
      min_speed_mps: Number($('#pe-hd-spd').value),
      reverse_angle_deg: Number($('#pe-hd-rev').value),
      flip_angle_deg: Number($('#pe-hd-flip').value),
      max_yaw_rate_deg_s: Number($('#pe-hd-rate').value) || 0,
      ego_motion: $('#pe-hd-ego').value,
      vehicle_only: $('#pe-hd-veh').checked,
    };
    out.trajectory = { enabled: $('#pe-traj-on').checked };
    out.attributes = {
      enabled: $('#pe-attr-on').checked,
      max_occluded_frames: Number($('#pe-attr-occ').value) || 6,
      forbid_occluded_and_outside: $('#pe-attr-both').checked,
      forbid_track_reuse: $('#pe-attr-reuse').checked,
    };
    return out;
  }

  $('#pe-select').onchange = (e) => loadDraftIntoEditor(e.target.value);
  $('#pe-add-cls').onclick = () => {
    state.draft = readDraftFromEditor();
    let idx = 1;
    while (state.draft.classes[`class_${idx}`]) idx++;
    state.draft.classes[`class_${idx}`] = {
      aliases: [`class_${idx}`], group: Object.keys(state.draft.groups)[0] || 'vehicle',
      is_vehicle: true, axis_free: false,
      size: { length: [1.0, 5.0], width: [1.0, 2.5], height: [1.0, 2.5] }, min_points: 5, max_speed_mps: 30,
    };
    renderClassTable();
  };
  $('#pe-new').onclick = () => {
    const base = clone(state.builtins.guideline_3d_cuboid_v1 || getActiveProfile());
    base.profile = 'custom_guideline_' + (Object.keys(state.customs).length + 1);
    base.description = 'Profile tự tạo trên giao diện';
    state.customs[base.profile] = base;
    saveCustoms();
    state.activeName = base.profile;
    refreshProfileSelectors();
    loadDraftIntoEditor(base.profile);
    setStatus(`Đã tạo profile mới '${base.profile}'`, 'ok');
  };
  $('#pe-dup').onclick = () => {
    const cur = readDraftFromEditor();
    const errs = QC.validateProfile(cur);
    if (errs.length) { setStatus('Profile chưa hợp lệ: ' + errs[0], 'err'); return; }
    cur.profile = (cur.profile || 'profile') + '_copy';
    state.customs[cur.profile] = cur;
    saveCustoms();
    state.activeName = cur.profile;
    refreshProfileSelectors();
    loadDraftIntoEditor(cur.profile);
    setStatus(`Đã nhân bản thành '${cur.profile}'`, 'ok');
  };
  $('#pe-save').onclick = () => {
    const prof = readDraftFromEditor();
    const errs = QC.validateProfile(prof);
    if (errs.length) { setStatus('Profile chưa hợp lệ: ' + errs[0], 'err'); return; }
    state.customs[prof.profile] = prof;
    saveCustoms();
    state.activeName = prof.profile;
    refreshProfileSelectors();
    loadDraftIntoEditor(prof.profile);
    setStatus(`Đã lưu & áp dụng profile '${prof.profile}'`, 'ok');
  };
  $('#pe-export').onclick = () => {
    const prof = readDraftFromEditor();
    const errs = QC.validateProfile(prof);
    if (errs.length) { setStatus('Profile chưa hợp lệ: ' + errs[0], 'err'); return; }
    downloadFile(`${prof.profile}.json`, JSON.stringify(prof, null, 2), 'application/json');
    setStatus(`Đã xuất file ${prof.profile}.json`, 'ok');
  };
  $('#pe-import').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const prof = JSON.parse(await f.text());
      const errs = QC.validateProfile(prof);
      if (errs.length) throw new Error(errs.join('; '));
      state.customs[prof.profile] = prof;
      saveCustoms();
      state.activeName = prof.profile;
      refreshProfileSelectors();
      loadDraftIntoEditor(prof.profile);
      setStatus(`Đã nhập profile '${prof.profile}'`, 'ok');
    } catch (err) {
      setStatus('Lỗi nhập JSON: ' + err.message, 'err');
    }
    e.target.value = '';
  };
  $('#pe-del').onclick = () => {
    const name = $('#pe-select').value;
    if (!state.customs[name]) { setStatus('Không thể xóa profile mặc định có sẵn', 'err'); return; }
    delete state.customs[name];
    saveCustoms();
    state.activeName = 'guideline_3d_cuboid_v1';
    refreshProfileSelectors();
    loadDraftIntoEditor(state.activeName);
    setStatus(`Đã xóa profile '${name}'`, 'ok');
  };

  // ---------------- khởi tạo
  (async function init() {
    loadCustoms();
    for (const name of BUILTIN_FILES) {
      try {
        const res = await fetch(chrome.runtime.getURL(`rules/${name}.json`));
        if (res.ok) state.builtins[name] = await res.json();
      } catch (_) {}
    }
    const savedActive = localStorage.getItem(ACTIVE_KEY);
    if (savedActive && allProfiles()[savedActive]) state.activeName = savedActive;
    else state.activeName = state.builtins.guideline_3d_cuboid_v1 ? 'guideline_3d_cuboid_v1' : Object.keys(allProfiles())[0];
    refreshProfileSelectors();
    renderAssumptions();
  })();
})();
