// Giao diện QC cuboid 3D trong trang CVAT (local & online).
// CHỈ ĐỌC: chỉ gọi GET tới API của chính trang CVAT, không sửa annotation, không gửi dữ liệu ra ngoài.
(function () {
  if (document.getElementById('qc-root')) return;
  const QC = self.QC;
  const { runJobQc } = self.QCJob;
  const GuidelineAI = self.QCGuidelineAI;
  const STORAGE_KEY = 'qc_custom_profiles_v1';
  const ACTIVE_KEY = 'qc_active_profile_v2';
  const DEFAULT_PROFILE = 'default(nuscene)';
  const GEMINI_KEY_STORAGE = 'qc_gemini_api_key_v1';
  const GEMINI_MODEL_STORAGE = 'qc_gemini_model_v1';
  const PANEL_SHORTCUT_KEY = 'qc_panel_shortcut_v1';
  const PANEL_POS_KEY = 'qc_panel_pos_v1';
  const DISPLAY_PREFS_KEY = 'qc_cvat_display_v1';
  const DEFAULT_DISPLAY_PREFS = {
    uiTheme: 'minimal', // 'minimal' | 'retro8bit'
    cvatDarkMode: false,
    toolDarkMode: false,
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
  const BUILTIN_FILES = ['default(nuscene)', 'av2', 'kitti', 'guideline_3d_cuboid_v1', 'default', 'default_legacy'];
  const JOBS_LIST_PATH = /^\/jobs\/?$/;
  const ANNOTATION_JOB_PATH = /\/jobs\/([1-9]\d*)\/?$/;
  const FRAME_PAGE_SIZE = 50;
  const ISSUE_PAGE_SIZE = 100;
  const PREVIEW_REFRESH_MS = 300;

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
      }, action === 'INSPECT' ? 7000 : 4500);
      pending.set(reqId, (res) => { clearTimeout(timer); resolve(res); });
      window.postMessage({ source: 'QC_EXT_TO_PAGE', reqId, action, payload }, '*');
    });
  }

  // ---------------- state
  const state = {
    builtins: {},     // name -> profile JSON
    customs: {},      // name -> profile JSON (lưu localStorage)
    activeName: DEFAULT_PROFILE,
    draft: null,      // profile đang sửa ở tab Profile
    check: undefined,
    frameMode: 'all', // 'all' | 'current' | 'specific'
    selectedFrame: '',
    currentCvatFrame: null,
    filterType: 'all',
    filterSev: 'all',
    expandAllFrames: true,
    framePage: 0,
    expandedFrame: null,
    issuePage: 0,
    calib: null,
    calibSummary: '',
    aiDoc: null,
    aiResult: null,
  };
  const listChecks = new Map();
  let selectedListCheck = null;
  let annotationCheck = null;
  let reportIndex = null;
  let framePickerGroups = null;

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
    return all[state.activeName] || all[DEFAULT_PROFILE] || all.guideline_3d_cuboid_v1 || all.default || Object.values(all)[0];
  }
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------------- tạo DOM
  const root = document.createElement('div');
  root.id = 'qc-root';
  root.innerHTML = `
    <div id="qc-panel">
      <span id="qc-resize" title="Kéo góc để đổi kích thước popup" aria-hidden="true"></span>
      <div class="qc-header" id="qc-drag-handle" title="Kéo để di chuyển cửa sổ · Nháy đúp để đưa về vị trí mặc định">
        <div class="qc-title">
          <svg class="qc-drag-icon" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>
          <span>QC Cuboid 3D</span>
          <span class="qc-pill" id="qc-active-pill">default(nuscene)</span>
        </div>
        <button class="qc-close" id="qc-close" title="Thu gọn" aria-label="Thu gọn">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
        </button>
      </div>
      <div class="qc-tabs">
        <button class="qc-tab active" data-tab="qc">Kiểm tra QC</button>
        <button class="qc-tab" data-tab="profile">Quản lý Profile</button>
        <button class="qc-tab" data-tab="settings">Cài đặt</button>
      </div>
      <div class="qc-statusbar" id="qc-status">
        <span id="qc-status-text">Sẵn sàng</span>
        <span id="qc-frame-now"></span>
      </div>
      <div class="qc-body">
        <!-- TAB 1: QC -->
        <div class="qc-tab-pane active" data-pane="qc">
          <div class="qc-card">
            <div class="qc-row">
              <label class="qc-field">Profile:
                <select class="qc-select" id="qc-prof-select" style="max-width:240px"></select>
              </label>
              <button class="qc-btn primary" id="qc-run" style="margin-left:auto"><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg><span>Chạy QC</span></button>
            </div>
            <div class="qc-row">
              <label class="qc-field"><input type="checkbox" id="qc-pcd" checked> Dùng dữ liệu LiDAR (tải PCD)</label>
              <div style="margin-left:auto;display:flex;gap:5px">
                <button class="qc-btn sm" id="qc-exp-json" disabled>Xuất JSON</button>
                <button class="qc-btn sm" id="qc-exp-csv" disabled>Xuất CSV</button>
              </div>
            </div>
            <details class="qc-advanced qc-v2d-panel" id="qc-v2d-details">
              <summary>
                <span>Cấu hình tham chiếu ảnh Cam 2D</span>
                <span class="qc-v2d-badge" id="qc-v2d-badge">Tắt</span>
              </summary>
              <div class="qc-advanced-body">
                <div class="qc-row">
                  <label class="qc-field" title="Mặc định tắt theo profile. Khi bật, dùng chung model YOLO11n ONNX với Python CLI (gồm cả chế độ zoom cận cảnh ROI) để bỏ qua cảnh báo ít điểm nếu ảnh Cam 2D thấy rõ vật thể. Lỗi nghiêm trọng 0 điểm luôn giữ nguyên.">
                    <input type="checkbox" id="qc-verify-2d"> Bật tham chiếu ảnh Cam 2D (bỏ qua cảnh báo ít điểm)
                  </label>
                  <button type="button" class="qc-btn sm" id="qc-calib-quick-btn" style="margin-left:auto">Nạp Calib</button>
                </div>
                <div class="qc-v2d-sliders" id="qc-v2d-sliders">
                  <label class="qc-field" title="Ngưỡng độ tự tin tối thiểu của model AI 2D. Giảm xuống (vd 10%–15%) để bắt thêm xe ở xa/bị che một phần; tăng lên (vd 30%–50%) để kiểm chặt hơn.">
                    Độ tự tin AI:
                    <input type="range" id="qc-v2d-conf" min="0.05" max="0.80" step="0.05" value="0.15" style="width:92px">
                    <span class="qc-range-val" id="qc-v2d-conf-val">15%</span>
                  </label>
                  <label class="qc-field" style="margin-left:auto" title="Ngưỡng trùng khớp diện tích (IoU 2D) giữa khung 3D chiếu và khung AI 2D.">
                    Khớp IoU:
                    <input type="range" id="qc-v2d-iou" min="0.10" max="0.60" step="0.05" value="0.25" style="width:76px">
                    <span class="qc-range-val" id="qc-v2d-iou-val">0.25</span>
                  </label>
                </div>
              </div>
            </details>
            <details class="qc-advanced">
              <summary>Tùy chọn nâng cao (Org, nội suy, Pose JSON)</summary>
              <div class="qc-advanced-body">
                <div class="qc-row">
                  <label class="qc-field">Org:
                    <input class="qc-input" type="text" id="qc-org" placeholder="(nếu có)" style="width:110px">
                  </label>
                  <label class="qc-field"><input type="checkbox" id="qc-interp"> Báo cả frame nội suy</label>
                </div>
                <div class="qc-row">
                  <button type="button" class="qc-btn sm" id="qc-pose-import" disabled>Nhập pose JSON</button>
                  <input type="file" id="qc-pose-file" accept=".json,application/json" hidden>
                  <button type="button" class="qc-btn sm" id="qc-pose-clear" disabled>Gỡ pose</button>
                  <span class="qc-field" id="qc-pose-status">Chưa có pose</span>
                </div>
              </div>
            </details>
            <div id="qc-floating-selection" hidden></div>
          </div>

          <div id="qc-lidar-preview" role="status" hidden></div>
          <div class="qc-metrics" id="qc-metrics" style="display:none">
            <div class="qc-metric"><div class="val" id="m-total-box">0</div><div class="lbl">Cuboid</div></div>
            <button type="button" class="qc-metric qc-metric-btn" id="m-err-box" data-sev="all" title="Lọc tất cả mức độ"><div class="val" id="m-total-err">0</div><div class="lbl" id="m-error-label">Tổng lỗi</div></button>
            <button type="button" class="qc-metric qc-metric-btn high" id="m-high-box" data-sev="high" title="Chỉ xem lỗi nghiêm trọng"><div class="val" id="m-high">0</div><div class="lbl">Nghiêm trọng</div></button>
            <button type="button" class="qc-metric qc-metric-btn med" id="m-med-box" data-sev="medium" title="Chỉ xem cảnh báo"><div class="val" id="m-med">0</div><div class="lbl">Cảnh báo</div></button>
            <button type="button" class="qc-metric qc-metric-btn low" id="m-low-box" data-sev="low" title="Chỉ xem lưu ý mức nhẹ"><div class="val" id="m-low">0</div><div class="lbl">Lưu ý</div></button>
          </div>

          <div id="qc-filters" style="display:none">
            <div class="qc-row qc-frame-filter-row">
              <div class="qc-seg" id="qc-frame-seg">
                <button class="active" data-fmode="all">Tất cả frame</button>
                <button data-fmode="current">Frame hiện tại</button>
              </div>
              <select class="qc-select" id="qc-frame-pick" style="width:135px"><option value="">Chọn frame…</option></select>
              <label class="qc-field" style="margin-left:auto"><input type="checkbox" id="qc-expand-all" checked> Hiện tất cả lỗi</label>
            </div>
            <div class="qc-chips" id="qc-sev-chips"></div>
            <div class="qc-chips" id="qc-type-chips"></div>
          </div>

          <div id="qc-v2d-summary" hidden></div>
          <div id="qc-results"></div>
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
            <details class="qc-advanced" id="ai-generator-details">
              <summary>Tạo Profile tự động từ tài liệu Guideline (AI · Gemini / Copy Prompt)</summary>
              <div class="qc-advanced-body qc-ai-body">
                <div class="qc-row">
                  <button type="button" class="qc-btn sm" id="ai-doc-pick">Chọn file Guideline (.pdf/.docx/.md)</button>
                  <input type="file" id="ai-doc-file" accept=".pdf,.docx,.md,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown" hidden>
                  <span class="qc-field qc-ai-doc-status" id="ai-doc-status">Chưa chọn tài liệu</span>
                </div>

                <div class="qc-ai-section">
                  <div class="qc-ai-subhead">Cách 1 · Sinh trực tiếp bằng Gemini API (BYOK — lưu key cục bộ trên máy)</div>
                  <div class="qc-row">
                    <input type="password" class="qc-input" id="ai-gemini-key" placeholder="Dán Gemini API Key (Google AI Studio)" style="flex:1;min-width:140px">
                    <select class="qc-select" id="ai-gemini-model" style="width:165px">
                      <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite</option>
                      <option value="gemini-3.5-flash">gemini-3.5-flash</option>
                      <option value="gemini-3-flash">gemini-3-flash</option>
                      <option value="gemini-2.5-flash-lite">gemini-2.5-flash-lite</option>
                    </select>
                  </div>
                  <div class="qc-row">
                    <button type="button" class="qc-btn primary sm" id="ai-run-gemini">Sinh Profile bằng Gemini AI</button>
                    <button type="button" class="qc-btn sm" id="ai-key-clear" title="Xóa API key đã lưu">Xóa key</button>
                  </div>
                </div>

                <div class="qc-ai-section">
                  <div class="qc-ai-subhead">Cách 2 · Không cần API Key (Copy Prompt → ChatGPT / Gemini Web → Dán JSON)</div>
                  <div class="qc-row">
                    <button type="button" class="qc-btn sm" id="ai-copy-prompt">Copy Prompt chuẩn</button>
                    <span class="qc-ai-hint">Dán sang AI web miễn phí (đính kèm file PDF nếu là PDF)</span>
                  </div>
                  <textarea class="qc-input qc-ai-textarea" id="ai-paste-json" rows="4" placeholder="Dán khối JSON kết quả từ AI web vào đây…"></textarea>
                  <div class="qc-row">
                    <button type="button" class="qc-btn sm" id="ai-parse-paste">Phân tích &amp; Xem trước JSON</button>
                  </div>
                </div>

                <div id="ai-review-box" class="qc-ai-review" hidden></div>
              </div>
            </details>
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
            <div class="qc-sec-title">3. Bật/tắt bộ kiểm tra & Ngưỡng</div>
            <div class="qc-grid2">
              <label class="qc-field"><input type="checkbox" id="pe-pts-on"> Kiểm điểm LiDAR</label>
              <label class="qc-field"><input type="checkbox" id="pe-floating-on"> Kiểm box lơ lửng</label>
              <label class="qc-field" title="Mặc định tắt; cần bật Dùng dữ liệu LiDAR ở tab Kiểm tra QC."><input type="checkbox" id="pe-sunken-on"> Kiểm box lún</label>
              <label class="qc-field"><input type="checkbox" id="pe-size-on"> Kiểm kích thước</label>
              <label class="qc-field"><input type="checkbox" id="pe-cons-on"> Khóa kích thước track</label>
              <label class="qc-field"><input type="checkbox" id="pe-ov-on"> Kiểm chồng nhau</label>
              <label class="qc-field"><input type="checkbox" id="pe-hd-on"> Kiểm hướng & Yaw</label>
              <label class="qc-field"><input type="checkbox" id="pe-traj-on"> Kiểm vận tốc quỹ đạo</label>
              <label class="qc-field"><input type="checkbox" id="pe-attr-on"> Kiểm thuộc tính & Track ID</label>
              <label class="qc-field" style="grid-column:1/-1" title="Mặc định tắt. Khi bật, tự kiểm chứng lỗi ít điểm LiDAR bằng ảnh camera 2D (ONNX)."><input type="checkbox" id="pe-cam2d-on"> Tham chiếu ảnh Cam 2D (bỏ qua lỗi ít điểm khi thấy rõ vật thể)</label>
              <label class="qc-field" style="grid-column:1/-1">Khoảng hở box lơ lửng tối đa (m): <input class="qc-input" type="number" min="0" step="0.01" id="pe-floating-gap" style="width:65px"></label>
              <label class="qc-field">Độ lún tối thiểu (m): <input class="qc-input" type="number" min="0" step="0.01" id="pe-sunken-depth" style="width:65px"></label>
              <label class="qc-field">Số góc đáy cần lún (1–4): <input class="qc-input" type="number" min="1" max="4" step="1" id="pe-sunken-corners" style="width:55px"></label>
            </div>
            <details class="qc-advanced">
              <summary>Thông số kỹ thuật nâng cao (IoU, Ego, Yaw, LiDAR…)</summary>
              <div class="qc-advanced-body">
                <div class="qc-grid2">
                  <label class="qc-field"><input type="checkbox" id="pe-pts-occ"> Bỏ qua điểm khi occluded</label>
                  <label class="qc-field">KC tham chiếu (m): <input class="qc-input" type="number" id="pe-pts-ref" style="width:65px"></label>
                  <label class="qc-field">Điểm sàn tối thiểu: <input class="qc-input" type="number" id="pe-pts-floor" style="width:65px"></label>
                  <label class="qc-field">Lệch track tối đa (%): <input class="qc-input" type="number" id="pe-cons-dev" style="width:65px"></label>
                  <label class="qc-field">Ngưỡng nghiêm trọng (%): <input class="qc-input" type="number" id="pe-size-high" style="width:65px"></label>
                  <label class="qc-field">IoU tối đa: <input class="qc-input" type="number" step="0.01" id="pe-ov-max" style="width:65px"></label>
                  <label class="qc-field qc-overlap-pairs">Cặp cho phép chồng (vd <code>pedestrian+bicycle, ...</code>):
                    <input class="qc-input" id="pe-ov-allow">
                  </label>
                  <label class="qc-field"><input type="checkbox" id="pe-hd-veh"> Chỉ kiểm hướng cho xe</label>
                  <label class="qc-field">Trục đầu xe (mũi tên đỏ):
                    <select class="qc-select" id="pe-hd-axis"><option>+x</option><option>-x</option><option>+y</option><option>-y</option></select>
                  </label>
                  <label class="qc-field">Hệ tọa độ kiểm hướng:
                    <select class="qc-select" id="pe-hd-reference">
                      <option value="lidar">LiDAR theo frame</option>
                      <option value="fixed">Đã cố định</option>
                    </select>
                  </label>
                  <label class="qc-field">Bù ego khi kiểm quỹ đạo:
                    <select class="qc-select" id="pe-hd-ego"><option value="median">median</option><option value="none">none</option></select>
                  </label>
                  <label class="qc-field">Vận tốc tối thiểu (m/s): <input class="qc-input" type="number" step="0.1" id="pe-hd-spd" style="width:65px"></label>
                  <label class="qc-field">Góc ngược chiều (°): <input class="qc-input" type="number" id="pe-hd-rev" style="width:65px"></label>
                  <label class="qc-field">Góc đảo đột ngột (°): <input class="qc-input" type="number" id="pe-hd-flip" style="width:65px"></label>
                  <label class="qc-field">Yaw nhảy tối đa (°/s): <input class="qc-input" type="number" id="pe-hd-rate" style="width:65px"></label>
                  <label class="qc-field">Occluded tối đa (frame): <input class="qc-input" type="number" id="pe-attr-occ" style="width:65px"></label>
                  <label class="qc-field"><input type="checkbox" id="pe-attr-both"> Cấm occluded + outside</label>
                  <label class="qc-field" style="grid-column:1/-1"><input type="checkbox" id="pe-attr-reuse"> Cấm tái sử dụng track_id sau khi outside</label>
                  <label class="qc-field">Cam 2D min conf: <input class="qc-input" type="number" min="0.05" max="1" step="0.05" id="pe-cam2d-conf" style="width:65px"></label>
                  <label class="qc-field">Cam 2D min IoU: <input class="qc-input" type="number" min="0" max="1" step="0.05" id="pe-cam2d-iou" style="width:65px"></label>
                </div>
              </div>
            </details>
          </div>

          <div class="qc-card">
            <div class="qc-sec-title">4. Shortcut key</div>
            <div class="qc-row">
              <label class="qc-field">Bật/tắt cửa sổ QC
                <input class="qc-input" id="pe-shortcut-key" style="width:165px" placeholder="Nhấn phím hoặc tổ hợp" readonly>
              </label>
              <button type="button" class="qc-btn sm" id="pe-shortcut-clear">Xóa phím</button>
            </div>
          </div>
        </div>

        <!-- TAB 3: SETTINGS (Giao diện · Hiển thị CVAT · Hướng dẫn) -->
        <div class="qc-tab-pane" data-pane="settings">
          <div class="qc-subtabs" role="tablist">
            <button type="button" class="qc-subtab active" data-subtab="appearance">Giao diện</button>
            <button type="button" class="qc-subtab" data-subtab="display">Hiển thị CVAT</button>
            <button type="button" class="qc-subtab" data-subtab="help">Hướng dẫn</button>
          </div>

          <!-- Sub-pane 1: Chọn giao diện & chế độ sáng/tối -->
          <div class="qc-subpane active" data-subpane="appearance">
            <div class="qc-card">
              <div class="qc-sec-title">1. Phong cách giao diện bảng QC 3D</div>
              <div class="qc-theme-grid">
                <button type="button" class="qc-theme-option" data-theme="minimal">
                  <span class="qc-theme-swatch qc-theme-swatch-minimal" aria-hidden="true">
                    <span></span><span></span><span></span>
                  </span>
                  <span class="qc-theme-meta">
                    <strong>Tối giản Hiện đại</strong>
                    <small>Phẳng, mảnh kiểu Swiss · hỗ trợ Sáng / Tối</small>
                  </span>
                </button>
                <button type="button" class="qc-theme-option" data-theme="retro8bit">
                  <span class="qc-theme-swatch qc-theme-swatch-8bit" aria-hidden="true">
                    <span></span><span></span><span></span>
                  </span>
                  <span class="qc-theme-meta">
                    <strong>8-Bit Retro 3D</strong>
                    <small>Nhám cổ điển · khối 3D cứng &amp; pixel · hỗ trợ Sáng / Tối</small>
                  </span>
                </button>
              </div>
            </div>

            <div class="qc-card">
              <div class="qc-sec-title">2. Chế độ Sáng / Tối (tách riêng CVAT &amp; Tool)</div>
              <div class="qc-row">
                <label class="qc-field">
                  <input type="checkbox" id="disp-cvat-dark-on"> Nền tối cho trang CVAT (CVAT Dark Mode)
                </label>
              </div>
              <div class="qc-row" id="disp-tool-dark-row">
                <label class="qc-field">
                  <input type="checkbox" id="disp-tool-dark-on"> Nền tối cho bảng QC 3D (áp dụng cho cả Tối giản &amp; 8-Bit Retro)
                </label>
              </div>
              <div class="qc-disp-note">
                Hai nút hoạt động độc lập: bạn có thể chọn Sáng hoặc Tối riêng cho CVAT và riêng cho bảng QC 3D ở cả hai phong cách giao diện.
              </div>
            </div>
          </div>

          <!-- Sub-pane 2: Hiển thị CVAT (màu chấm cuboid & LiDAR) -->
          <div class="qc-subpane" data-subpane="display">
            <div class="qc-card">
              <div class="qc-sec-title">1. Màu chấm neo của Cuboid (3D &amp; Top / Side / Front)</div>
              <div class="qc-row">
                <label class="qc-field">
                  <input type="checkbox" id="disp-cuboid-on"> Tùy chỉnh màu chấm neo cuboid
                </label>
              </div>
              <div class="qc-row qc-disp-controls">
                <label class="qc-field">Màu chấm:
                  <input type="color" class="qc-color-input" id="disp-cuboid-color" value="#facc15">
                  <code class="qc-color-hex" id="disp-cuboid-hex">#FACC15</code>
                </label>
                <label class="qc-field" style="margin-left:auto">Kích thước:
                  <input type="range" id="disp-cuboid-size" min="3" max="16" step="1" value="8" style="width:92px">
                  <span class="qc-range-val" id="disp-cuboid-size-val">8 px</span>
                </label>
              </div>
              <div class="qc-swatches" data-target="cuboid">
                <button type="button" class="qc-swatch" data-color="#facc15" style="background:#facc15" title="Vàng nổi bật"></button>
                <button type="button" class="qc-swatch" data-color="#f43f5e" style="background:#f43f5e" title="Đỏ hồng"></button>
                <button type="button" class="qc-swatch" data-color="#22d3ee" style="background:#22d3ee" title="Xanh ngọc"></button>
                <button type="button" class="qc-swatch" data-color="#4ade80" style="background:#4ade80" title="Xanh lá"></button>
                <button type="button" class="qc-swatch" data-color="#fb923c" style="background:#fb923c" title="Cam"></button>
                <button type="button" class="qc-swatch" data-color="#e879f9" style="background:#e879f9" title="Tím sáng"></button>
              </div>
            </div>

            <div class="qc-card">
              <div class="qc-sec-title">2. Màu điểm LiDAR (Point Cloud)</div>
              <div class="qc-row">
                <label class="qc-field">
                  <input type="checkbox" id="disp-lidar-on"> Tùy chỉnh màu đám mây điểm LiDAR
                </label>
              </div>
              <div class="qc-row qc-disp-controls">
                <label class="qc-field">Màu điểm:
                  <input type="color" class="qc-color-input" id="disp-lidar-color" value="#38bdf8">
                  <code class="qc-color-hex" id="disp-lidar-hex">#38BDF8</code>
                </label>
                <label class="qc-field" style="margin-left:auto">Kích thước:
                  <input type="range" id="disp-lidar-size" min="1" max="8" step="0.5" value="2" style="width:92px">
                  <span class="qc-range-val" id="disp-lidar-size-val">2 px</span>
                </label>
              </div>
              <div class="qc-swatches" data-target="lidar">
                <button type="button" class="qc-swatch" data-color="#38bdf8" style="background:#38bdf8" title="Xanh dương sáng"></button>
                <button type="button" class="qc-swatch" data-color="#fde047" style="background:#fde047" title="Vàng sáng"></button>
                <button type="button" class="qc-swatch" data-color="#4ade80" style="background:#4ade80" title="Xanh lá"></button>
                <button type="button" class="qc-swatch" data-color="#fb923c" style="background:#fb923c" title="Cam"></button>
                <button type="button" class="qc-swatch" data-color="#f8fafc" style="background:#f8fafc" title="Trắng"></button>
                <button type="button" class="qc-swatch" data-color="#94a3b8" style="background:#94a3b8" title="Xám dịu"></button>
              </div>
            </div>

            <div class="qc-card">
              <div class="qc-sec-title">3. Khoảng cách tới xe LiDAR &amp; Chiếu box 3D lên 6 camera 2D</div>
              <div class="qc-row">
                <label class="qc-field">
                  <input type="checkbox" id="disp-dist-hud-on"> Hiện thanh HUD khoảng cách (m) của cuboid đang chọn
                </label>
              </div>
              <div class="qc-row">
                <label class="qc-field">
                  <input type="checkbox" id="disp-dist-3d-on"> Hiện nhãn số mét trực tiếp trên khung 3D
                </label>
              </div>
              <div class="qc-row" style="margin-top:6px">
                <label class="qc-field">
                  <input type="checkbox" id="disp-cam2d-on"> Chiếu khung box 3D lên ảnh 2D của 6 camera
                </label>
              </div>
              <div class="qc-row" style="margin-top:6px">
                <button type="button" class="qc-btn sm" id="disp-calib-import">Nhập Calibration JSON</button>
                <input type="file" id="disp-calib-file" accept=".json,application/json" hidden>
                <button type="button" class="qc-btn sm" id="disp-calib-clear" disabled>Gỡ Calibration</button>
                <span class="qc-field" id="disp-calib-status">Chưa có calibration</span>
              </div>
              <div class="qc-disp-note">
                Khoảng cách (m) hoạt động trực tiếp không cần file ngoài. Chiếu box 3D lên 6 ảnh camera cần nạp file <code>*_calib.json</code> (tạo bằng <code>python scripts/export_nuscenes_calib.py --all-cvat-ready</code>).
              </div>
            </div>

            <div class="qc-card">
              <div class="qc-row">
                <span class="qc-disp-status" id="disp-status">Đang dùng hiển thị mặc định (sáng).</span>
                <div style="margin-left:auto;display:flex;gap:6px">
                  <button type="button" class="qc-btn sm" id="disp-reapply">Áp dụng lại</button>
                  <button type="button" class="qc-btn sm" id="disp-reset">Mặc định</button>
                </div>
              </div>
            </div>
          </div>

          <!-- Sub-pane 3: Hướng dẫn -->
          <div class="qc-subpane" data-subpane="help">
            <div class="qc-card">
              <div class="qc-sec-title">Cách sử dụng nhanh</div>
              <ul class="qc-help-list">
                <li>Từ danh sách <b>Jobs</b>, mở menu ⋯ và chọn <b>QC job</b> để kiểm tra các box đã lưu. Bấm lại cùng job để xem báo cáo đã chạy trong tab.</li>
                <li>Bấm <b>Soi 3D</b> để xem frame có lỗi. Từ danh sách Jobs, frame mở trong tab mới. Trong trang annotation, bạn cũng có thể <b>ấn đúp</b> vào thẻ lỗi để soi cuboid.</li>
                <li><b>Lọc theo frame:</b> chuyển giữa <i>Tất cả frame</i>, <i>Frame hiện tại</i>, hoặc chọn riêng từng frame có lỗi.</li>
                <li><b>Box lơ lửng</b> cần bật <i>Dùng dữ liệu LiDAR</i>. Bật hoặc chỉnh ngưỡng của phép kiểm tra trong <i>Quản lý Profile → Bật/tắt bộ kiểm tra &amp; Ngưỡng</i>.</li>
                <li><b>Quản lý Profile:</b> tạo/chỉnh sửa quy tắc trực tiếp bằng biểu mẫu, lưu vào trình duyệt, hoặc <b>Xuất file JSON</b> để dùng chung cho công cụ benchmark Python (<code>--rules file.json</code>).</li>
                <li><b>Di chuyển cửa sổ:</b> kéo thanh tiêu đề <b>QC Cuboid 3D</b> để đặt ở mọi nơi trên màn hình (nháy đúp để đưa về góc phải).</li>
                <li><b>Lưu ý an toàn:</b> extension chỉ gọi <code>GET</code> tới API của chính trang CVAT, không tự sửa dữ liệu và không gửi dữ liệu ra ngoài.</li>
              </ul>
            </div>
            <div class="qc-card" id="qc-assumptions-card">
              <div class="qc-sec-title">Ghi chú &amp; Giả định của profile hiện tại</div>
              <ul class="qc-help-list" id="qc-assumptions-list"></ul>
            </div>
          </div>
        </div>
      </div>
    </div>
    <button id="qc-fab" title="Mở bảng QC cuboid 3D">
      <span class="qc-fab-dot"></span>
      <span>QC 3D</span>
      <span class="qc-fab-badge" id="qc-fab-count" style="display:none">0</span>
    </button>
    <div id="qc-compare-modal" class="qc-compare-modal" hidden role="dialog" aria-modal="true" aria-label="Đối chiếu 3D LiDAR và Ảnh 2D">
      <div class="qc-compare-dialog">
        <div class="qc-compare-head">
          <div class="qc-compare-title-wrap">
            <strong id="qc-cmp-title">Đối chiếu 3D LiDAR ↔ Ảnh Camera 2D</strong>
            <span class="qc-pill" id="qc-cmp-sub"></span>
          </div>
          <div class="qc-compare-head-actions">
            <button type="button" class="qc-btn sm" id="qc-cmp-prev" title="Mục trước">‹ Trước</button>
            <span class="qc-cmp-counter" id="qc-cmp-counter"></span>
            <button type="button" class="qc-btn sm" id="qc-cmp-next" title="Mục sau">Sau ›</button>
            <button type="button" class="qc-close" id="qc-cmp-close" aria-label="Đóng">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
            </button>
          </div>
        </div>
        <div class="qc-compare-grid">
          <div class="qc-compare-pane">
            <div class="qc-compare-pane-head">
              <span>1. Đám mây điểm LiDAR 3D &amp; Cuboid</span>
              <div class="qc-compare-view-btns">
                <button type="button" class="qc-btn sm active" id="qc-cmp-view-3d">Góc 3D</button>
                <button type="button" class="qc-btn sm" id="qc-cmp-view-bev">Từ trên (BEV)</button>
              </div>
            </div>
            <div class="qc-compare-stage">
              <canvas id="qc-cmp-3d-canvas" width="520" height="330" title="Kéo chuột ngang để xoay góc nhìn 3D"></canvas>
            </div>
            <div class="qc-compare-legend" id="qc-cmp-3d-meta"></div>
          </div>
          <div class="qc-compare-pane">
            <div class="qc-compare-pane-head">
              <span id="qc-cmp-2d-head">2. Ảnh Camera 2D</span>
              <span class="qc-pill" id="qc-cmp-iou-pill"></span>
            </div>
            <div class="qc-compare-stage">
              <img id="qc-cmp-2d-img" alt="Ảnh đối chiếu Camera 2D">
            </div>
            <div class="qc-compare-legend" id="qc-cmp-2d-legend"></div>
          </div>
        </div>
        <div class="qc-compare-foot">
          <div class="qc-compare-explain" id="qc-cmp-explain"></div>
          <div class="qc-compare-foot-btns">
            <button type="button" class="qc-btn sm" id="qc-cmp-inspect">Soi trực tiếp trên CVAT 3D</button>
            <button type="button" class="qc-btn sm" id="qc-cmp-restore">Khôi phục lỗi này</button>
            <button type="button" class="qc-btn primary sm" id="qc-cmp-ok">Đóng</button>
          </div>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(root);

  const $ = (sel) => root.querySelector(sel);
  const $$ = (sel) => Array.from(root.querySelectorAll(sel));

  function setStatus(text, kind) {
    $('#qc-status-text').textContent = text;
    const bar = $('#qc-status');
    bar.className = 'qc-statusbar' + (kind ? ' ' + kind : '');
  }

  function updateCurrentFrame(frame) {
    if (frame == null || frame === state.currentCvatFrame) return false;
    state.currentCvatFrame = frame;
    $('#qc-frame-now').textContent = `Frame: ${frame}`;
    return true;
  }

  function renderFloatingStatus(profile, stats, snapshot) {
    const selection = $('#qc-floating-selection');
    selection.hidden = true;
    if (!profile) return;
    const settings = QC.floatingSettings(profile);
    if (!settings.enabled || !stats) return;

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
  const panelToggle = $('#qc-fab');
  panelToggle.onclick = () => {
    if (panel.classList.toggle('open')) {
      if (hasCustomPos) {
        const rect = panel.getBoundingClientRect();
        applyPanelPosition(rect.left, rect.top, { save: false });
      }
      syncPanelCheck();
    }
  };
  $('#qc-close').onclick = () => panel.classList.remove('open');

  const shortcutInput = $('#pe-shortcut-key');
  const shortcutClear = $('#pe-shortcut-clear');
  const ignoredKeys = new Set(['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'Dead', 'Process', 'Unidentified']);
  let panelShortcut = '';

  function showPanelShortcut(shortcut) {
    panelShortcut = shortcut;
    shortcutInput.value = shortcut;
    shortcutClear.disabled = !shortcut;
    panelToggle.title = shortcut ? `Bật/tắt bảng QC (${shortcut})` : 'Mở bảng QC cuboid 3D';
  }

  function savePanelShortcut(shortcut) {
    if (shortcut) localStorage.setItem(PANEL_SHORTCUT_KEY, shortcut);
    else localStorage.removeItem(PANEL_SHORTCUT_KEY);
    showPanelShortcut(shortcut);
    setStatus(shortcut ? `Đã lưu phím tắt ${shortcut}.` : 'Đã xóa phím tắt.', 'ok');
  }

  function shortcutFromEvent(event) {
    const { key } = event;
    if (!key || ignoredKeys.has(key) || event.isComposing || event.getModifierState('AltGraph')) return '';
    const parts = [];
    if (event.ctrlKey) parts.push('Ctrl');
    if (event.altKey) parts.push('Alt');
    if (event.shiftKey) parts.push('Shift');
    if (event.metaKey) parts.push('Meta');
    parts.push(key === ' ' ? 'Space' : key.length === 1 ? key.toUpperCase() : key);
    return parts.join('+');
  }

  showPanelShortcut(localStorage.getItem(PANEL_SHORTCUT_KEY) || '');
  shortcutClear.onclick = () => savePanelShortcut('');
  window.addEventListener('storage', (event) => {
    if (event.storageArea === localStorage && (event.key === PANEL_SHORTCUT_KEY || event.key === null)) {
      showPanelShortcut(event.newValue || '');
    }
  });
  window.addEventListener('keydown', (event) => {
    const recording = event.target === shortcutInput;
    if (event.defaultPrevented || event.repeat || (!recording && !panelShortcut)) return;
    const shortcut = shortcutFromEvent(event);
    if (!shortcut) return;
    if (!recording) {
      if (shortcut !== panelShortcut) return;
      const editing = event.composedPath().some((node) => node instanceof HTMLElement &&
        (node.isContentEditable || node.matches('input, textarea, select, [role="textbox"]')));
      if (editing) return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (recording) {
      savePanelShortcut(shortcut);
      shortcutInput.blur();
    } else {
      panelToggle.click();
    }
  }, true);

  // ---------------- kéo di chuyển cửa sổ & đổi kích thước
  const dragHandle = $('#qc-drag-handle');
  const resizeGrip = $('#qc-resize');
  let dragStart = null;
  let resizeStart = null;
  let hasCustomPos = false;

  function clampPanelPosition(left, top, width, height) {
    const pad = 8;
    const maxLeft = Math.max(pad, window.innerWidth - width - pad);
    const maxTop = Math.max(pad, window.innerHeight - height - pad);
    return {
      left: Math.min(Math.max(pad, Math.round(left)), maxLeft),
      top: Math.min(Math.max(pad, Math.round(top)), maxTop),
    };
  }

  function applyPanelPosition(left, top, { save = false } = {}) {
    const rect = panel.getBoundingClientRect();
    const w = rect.width || 560;
    const h = rect.height || Math.min(window.innerHeight * 0.78, 760);
    const clamped = clampPanelPosition(left, top, w, h);
    panel.style.left = `${clamped.left}px`;
    panel.style.top = `${clamped.top}px`;
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
    hasCustomPos = true;
    if (save) {
      try { localStorage.setItem(PANEL_POS_KEY, JSON.stringify(clamped)); } catch (_) {}
    }
  }

  function resetPanelPosition() {
    panel.style.left = '';
    panel.style.top = '';
    panel.style.right = '';
    panel.style.bottom = '';
    hasCustomPos = false;
    try { localStorage.removeItem(PANEL_POS_KEY); } catch (_) {}
  }

  function restorePanelPosition() {
    try {
      const saved = JSON.parse(localStorage.getItem(PANEL_POS_KEY) || 'null');
      if (saved && Number.isFinite(saved.left) && Number.isFinite(saved.top)) {
        applyPanelPosition(saved.left, saved.top, { save: false });
      }
    } catch (_) {}
  }

  dragHandle.onpointerdown = (event) => {
    if (dragStart || resizeStart || !event.isPrimary || event.button !== 0) return;
    if (event.target.closest('button, input, select, a')) return;
    const rect = panel.getBoundingClientRect();
    dragStart = {
      pointerId: event.pointerId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
    };
    panel.classList.add('dragging');
    dragHandle.setPointerCapture(event.pointerId);
    event.preventDefault();
  };
  dragHandle.onpointermove = (event) => {
    if (event.pointerId !== dragStart?.pointerId) return;
    applyPanelPosition(event.clientX - dragStart.offsetX, event.clientY - dragStart.offsetY, { save: false });
  };
  dragHandle.onlostpointercapture = () => {
    if (!dragStart) return;
    const rect = panel.getBoundingClientRect();
    applyPanelPosition(rect.left, rect.top, { save: true });
    panel.classList.remove('dragging');
    dragStart = null;
  };
  dragHandle.ondblclick = (event) => {
    if (event.target.closest('button, input, select, a')) return;
    resetPanelPosition();
  };

  window.addEventListener('resize', () => {
    if (!hasCustomPos || !panel.classList.contains('open')) return;
    const rect = panel.getBoundingClientRect();
    applyPanelPosition(rect.left, rect.top, { save: false });
  });

  resizeGrip.onpointerdown = (event) => {
    if (resizeStart || dragStart || !event.isPrimary || event.button !== 0) return;
    const rect = panel.getBoundingClientRect();
    resizeStart = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      width: rect.width,
      height: rect.height,
      right: rect.right,
      bottom: rect.bottom,
    };
    resizeGrip.setPointerCapture(event.pointerId);
    event.preventDefault();
  };
  resizeGrip.onpointermove = (event) => {
    if (event.pointerId !== resizeStart?.pointerId) return;
    const minW = Math.min(360, window.innerWidth - 24);
    const minH = Math.min(260, window.innerHeight - 24);
    const maxW = hasCustomPos ? resizeStart.right - 8 : window.innerWidth - 24;
    const maxH = hasCustomPos ? resizeStart.bottom - 8 : window.innerHeight - 24;
    const width = Math.min(Math.max(minW, resizeStart.width + resizeStart.x - event.clientX), maxW);
    const height = Math.min(Math.max(minH, resizeStart.height + resizeStart.y - event.clientY), maxH);
    panel.style.width = `${Math.round(width)}px`;
    panel.style.height = `${Math.round(height)}px`;
    if (hasCustomPos) {
      applyPanelPosition(resizeStart.right - width, resizeStart.bottom - height, { save: false });
    }
  };
  resizeGrip.onlostpointercapture = () => {
    if (resizeStart && hasCustomPos) {
      const rect = panel.getBoundingClientRect();
      applyPanelPosition(rect.left, rect.top, { save: true });
    }
    resizeStart = null;
  };
  restorePanelPosition();

  $$('.qc-tab').forEach((btn) => {
    btn.onclick = () => {
      $$('.qc-tab').forEach((b) => b.classList.toggle('active', b === btn));
      $$('.qc-tab-pane').forEach((p) => p.classList.toggle('active', p.dataset.pane === btn.dataset.tab));
      if (btn.dataset.tab === 'profile') loadDraftIntoEditor(state.activeName);
      if (btn.dataset.tab === 'settings') renderAssumptions();
    };
  });

  $$('.qc-subtab').forEach((btn) => {
    btn.onclick = () => {
      $$('.qc-subtab').forEach((b) => b.classList.toggle('active', b === btn));
      $$('.qc-subpane').forEach((p) => p.classList.toggle('active', p.dataset.subpane === btn.dataset.subtab));
      if (btn.dataset.subtab === 'help') renderAssumptions();
    };
  });

  // ---------------- chạy QC
  const orgInput = $('#qc-org');
  orgInput.value = new URL(location.href).searchParams.get('org') || localStorage.getItem('qc_org') || '';
  orgInput.addEventListener('input', () => {
    const org = orgInput.value.trim();
    if (org) localStorage.setItem('qc_org', org);
    else localStorage.removeItem('qc_org');
  });
  $('#qc-pcd').onchange = () => renderFloatingStatus(getActiveProfile());

  function createCheck(jobId, jobUrl = null) {
    return {
      jobId, jobUrl, report: null, preview: null, dismissedCount: 0, running: false, status: null,
      framePoses: null, loadingPose: false,
    };
  }

  function currentCheck() {
    if (JOBS_LIST_PATH.test(location.pathname)) return selectedListCheck;
    const match = location.pathname.match(ANNOTATION_JOB_PATH);
    if (!match) return null;
    const jobId = Number(match[1]);
    if (!Number.isSafeInteger(jobId)) return null;
    if (annotationCheck?.jobId !== jobId) annotationCheck = createCheck(jobId);
    return annotationCheck;
  }

  function isDisplayed(check) {
    return state.check === check && currentCheck() === check;
  }

  function updateRunControls() {
    const check = state.check;
    const busy = !check || check.running || check.loadingPose;
    const button = $('#qc-run');
    button.disabled = busy;
    $('#qc-pose-import').disabled = busy;
    $('#qc-pose-clear').disabled = busy || !check.framePoses;
    $('#qc-pose-status').textContent = check?.loadingPose
      ? 'Đang đọc pose…'
      : check?.framePoses ? `${check.framePoses.size} frame có pose` : 'Chưa có pose';
    button.innerHTML = check?.jobUrl && check.report
      ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg><span>Chạy lại QC</span>'
      : '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg><span>Chạy QC</span>';
  }

  function syncPanelCheck() {
    const check = currentCheck();
    if (state.check === check) return check;

    state.check = check;
    state.currentCvatFrame = null;
    state.frameMode = 'all';
    resetResultFilters();
    $('#qc-frame-now').textContent = check?.jobUrl ? `Job #${check.jobId}` : '';
    $$('#qc-frame-seg button').forEach((button) => {
      button.hidden = Boolean(check?.jobUrl) && button.dataset.fmode === 'current';
      button.classList.toggle('active', button.dataset.fmode === 'all');
    });
    renderFloatingStatus();
    updateRunControls();
    updateResultControls();
    renderResults();

    const message = !check && JOBS_LIST_PATH.test(location.pathname)
      ? 'Mở menu ⋯ của job và chọn QC job.'
      : check ? 'Sẵn sàng · bấm Chạy QC để kiểm tra.' : 'Mở một job CVAT để chạy QC.';
    setStatus(check?.status?.text ?? message, check?.status?.kind);
    return check;
  }

  function selectListJob({ jobId, url }) {
    if (!JOBS_LIST_PATH.test(location.pathname)) return;
    if (!listChecks.has(jobId)) listChecks.set(jobId, createCheck(jobId, url));
    const check = listChecks.get(jobId);
    selectedListCheck = check;
    $('.qc-tab[data-tab="qc"]').click();
    panel.classList.add('open');
    syncPanelCheck();
    if (!check.report) void runCheck(check);
  }

  function setCheckStatus(check, text, kind = '') {
    check.status = { text, kind };
    if (isDisplayed(check)) setStatus(text, kind);
  }

  $('#qc-pose-import').onclick = () => $('#qc-pose-file').click();
  $('#qc-pose-file').onchange = async (event) => {
    const input = event.currentTarget;
    const file = input.files[0];
    input.value = '';
    const check = syncPanelCheck();
    if (!file || !check || check.running || check.loadingPose) return;
    check.loadingPose = true;
    updateRunControls();
    try {
      check.framePoses = QC.parseFramePoses(JSON.parse(await file.text()));
      setCheckStatus(check, `Đã nạp pose cho job #${check.jobId}. Bấm Chạy QC để áp dụng.`, 'ok');
    } catch (error) {
      setCheckStatus(check, `Lỗi nhập pose: ${error.message}`, 'err');
    } finally {
      check.loadingPose = false;
      if (isDisplayed(check)) updateRunControls();
    }
  };
  $('#qc-pose-clear').onclick = () => {
    const check = syncPanelCheck();
    if (!check || check.running || check.loadingPose) return;
    check.framePoses = null;
    updateRunControls();
    setCheckStatus(check, 'Đã gỡ pose. Bấm Chạy QC để cập nhật kết quả.', 'ok');
  };

  function receiveLidarFrame(check, frameResult) {
    const firstFrame = !check.preview;
    if (firstFrame) {
      check.preview = {
        boxCount: frameResult.boxCount, total: frameResult.total, completed: 0, missing: 0,
        index: indexReport(), timer: null,
      };
      if (isDisplayed(check)) resetResultFilters();
    }
    const preview = check.preview;
    preview.completed = frameResult.completed;
    if (!frameResult.hasPointCloud) preview.missing++;
    indexIssues(preview.index, frameResult.issues);

    if (!isDisplayed(check) || preview.timer !== null) return;
    const refresh = () => {
      preview.timer = null;
      if (check.preview !== preview || !isDisplayed(check)) return;
      const body = $('.qc-body');
      const scrollTop = body.scrollTop;
      updateResultControls();
      renderResults();
      body.scrollTop = scrollTop;
    };
    if (firstFrame) refresh();
    else preview.timer = setTimeout(refresh, PREVIEW_REFRESH_MS);
  }

  async function runCheck(check) {
    if (check.running || check.loadingPose) return;
    check.running = true;
    let runActive = true;
    setCheckStatus(check, 'Đang chuẩn bị kiểm tra…');
    if (isDisplayed(check)) {
      updateRunControls();
      renderFloatingStatus();
      if (!check.report) renderResults();
    }

    try {
      await profilesReady;
      const { jobId, jobUrl } = check;
      const activeProfile = getActiveProfile();
      if (!activeProfile) throw new Error('Chưa nạp được profile QC');
      const profile = clone(activeProfile);
      profile.report_interpolated = $('#qc-interp').checked;

      const org = jobUrl?.searchParams.get('org') || $('#qc-org').value.trim();
      if (org) localStorage.setItem('qc_org', org);
      else localStorage.removeItem('qc_org');
      const useGroundGeometry = QC.floatingSettings(profile).enabled || QC.sunkenSettings(profile).enabled;
      const readCanvas = jobUrl
        ? undefined
        : () => useGroundGeometry ? bridge('GET_FRAME_CUBOIDS', { jobId }) : bridge('GET_STATE');
      const frameAtStart = state.currentCvatFrame;
      const useVision2d = $('#qc-verify-2d').checked;
      const vision2dSettings = {
        min_conf: Number($('#qc-v2d-conf').value) || 0.15,
        min_iou_2d: Number($('#qc-v2d-iou').value) || 0.25,
      };
      const { report, snapshot, canvasFrame, floatingStats, pointCloudFailures } = await runJobQc({
        origin: location.origin,
        jobId,
        org,
        profile,
        framePoses: check.framePoses,
        useLidar: $('#qc-pcd').checked,
        calib: state.calib,
        useVision2d,
        vision2dSettings,
        readCanvas,
        onProgress: (message) => {
          if (runActive) setCheckStatus(check, message);
        },
        onLidarFrame: (result) => {
          if (runActive) receiveLidarFrame(check, result);
        },
      });

      check.report = report;
      check.dismissedCount = 0;
      if (isDisplayed(check)) {
        if (!check.preview) resetResultFilters();
        if (!jobUrl) {
          // Giữ frame mới nếu người dùng đã đổi frame trong lúc tải LiDAR.
          if (state.currentCvatFrame === frameAtStart) updateCurrentFrame(canvasFrame);
          renderFloatingStatus(profile, floatingStats, snapshot);
        }
      }

      let warning = '';
      if (pointCloudFailures.length) {
        const first = pointCloudFailures[0];
        warning = ` (thiếu PCD ở frame ${first.frame}: ${first.error.message})`;
        console.warn(`[QC] Job #${jobId} thiếu PCD ở ${pointCloudFailures.length} frame`, pointCloudFailures);
      }
      const v2dNote = report.vision2dStats?.suppressed
        ? ` · Cam 2D bỏ qua ${report.vision2dStats.suppressed} lỗi ít điểm`
        : '';
      setCheckStatus(
        check,
        report.boxCount === 0
          ? `Job #${jobId} chưa có cuboid nào.`
          : `Đã kiểm tra ${report.boxCount} cuboid (profile '${report.profile}')${v2dNote}${warning}`,
        report.issues.length || pointCloudFailures.length ? '' : 'ok',
      );
    } catch (e) {
      if (check.preview && isDisplayed(check)) resetResultFilters();
      setCheckStatus(check, 'Lỗi: ' + e.message, 'err');
      console.error('[QC]', e);
    } finally {
      runActive = false;
      clearTimeout(check.preview?.timer);
      check.preview = null;
      check.running = false;
      if (isDisplayed(check)) {
        updateRunControls();
        updateResultControls();
        renderResults();
      }
    }
  }

  $('#qc-run').onclick = () => {
    const check = syncPanelCheck();
    if (check) void runCheck(check);
  };

  function updateResultControls() {
    const check = state.check;
    const n = check?.preview?.index.issueCount ?? check?.report?.issues.length ?? 0;
    const fab = $('#qc-fab');
    const badge = $('#qc-fab-count');
    fab.classList.toggle('has-err', n > 0);
    badge.style.display = n > 0 ? 'inline-block' : 'none';
    badge.textContent = String(n);
    const canExport = Boolean(check?.report && !check.preview);
    $('#qc-exp-json').disabled = !canExport;
    $('#qc-exp-csv').disabled = !canExport;
  }

  function dismissIssue(item) {
    const check = syncPanelCheck();
    if (check?.preview) return;
    const issues = check?.report?.issues;
    const index = issues?.indexOf(item) ?? -1;
    if (index < 0) return;
    const body = $('.qc-body');
    const scrollTop = body.scrollTop;

    issues.splice(index, 1);
    reportIndex = null;
    check.dismissedCount++;
    if (state.filterType !== 'all' && !issues.some((issue) => issue.type === state.filterType)) state.filterType = 'all';
    if (state.selectedFrame !== '' && !issues.some((issue) => issue.frame === Number(state.selectedFrame))) {
      state.selectedFrame = '';
    }
    updateResultControls();
    renderResults();
    body.scrollTop = scrollTop;
    if (!check.running) setCheckStatus(check, `Đã bỏ qua lỗi ở frame ${item.frame} trong lượt QC này.`, 'ok');
  }

  // ---------------- lọc & hiển thị kết quả
  function resetResultPage() {
    state.framePage = 0;
    state.expandedFrame = null;
    state.issuePage = 0;
  }

  function resetResultFilters() {
    state.selectedFrame = '';
    state.filterType = 'all';
    state.filterSev = 'all';
    resetResultPage();
  }

  function indexReport(report) {
    const index = { report, byFrame: new Map(), typeCounts: new Map(), issueCount: 0, nHigh: 0, nMed: 0, nLow: 0, groups: null };
    if (report) indexIssues(index, report.issues);
    return index;
  }

  function indexIssues(index, issues) {
    if (!issues.length) return;
    const { byFrame, typeCounts } = index;
    for (const issue of issues) {
      let group = byFrame.get(issue.frame);
      if (!group) {
        group = { frame: issue.frame, issues: [], high: 0 };
        byFrame.set(issue.frame, group);
      }
      group.issues.push(issue);
      if (issue.severity === 'high') {
        group.high++;
        index.nHigh++;
      } else if (issue.severity === 'medium') {
        index.nMed++;
      } else {
        index.nLow++;
      }
      typeCounts.set(issue.type, (typeCounts.get(issue.type) ?? 0) + 1);
    }
    index.issueCount += issues.length;
    index.groups = null;
  }

  function getFilteredFrames(index) {
    const { frameMode, currentCvatFrame, selectedFrame, filterType, filterSev } = state;
    const frame = frameMode === 'current' && currentCvatFrame != null
      ? currentCvatFrame
      : selectedFrame === '' ? null : Number(selectedFrame);
    const group = index.byFrame.get(frame);
    const groups = frame === null ? index.groups : group ? [group] : [];
    if (filterType === 'all' && filterSev === 'all') return groups;

    const filtered = [];
    for (const group of groups) {
      const issues = group.issues.filter((issue) =>
        (filterType === 'all' || issue.type === filterType) &&
        (filterSev === 'all' || issue.severity === filterSev));
      if (issues.length) {
        filtered.push({ frame: group.frame, issues, high: issues.filter((issue) => issue.severity === 'high').length });
      }
    }
    return filtered;
  }

  function renderResults() {
    const check = state.check;
    const preview = check?.preview;
    const report = check?.report;
    const result = preview ?? report;
    const box = $('#qc-results');
    const v2dBox = $('#qc-v2d-summary');
    const progress = $('#qc-lidar-preview');
    progress.hidden = !preview;
    if (preview) {
      const missing = preview.missing ? ` · Thiếu PCD ở ${preview.missing} frame` : '';
      progress.textContent = `Kết quả tạm thời · LiDAR ${preview.completed}/${preview.total} frame${missing}`;
    }
    if (!preview && report && (report.suppressedBy2d?.length || report.vision2dWarning)) {
      v2dBox.hidden = false;
      renderVision2dSummary(check, report, v2dBox);
    } else {
      v2dBox.hidden = true;
      v2dBox.replaceChildren();
    }
    $('#qc-metrics').style.display = result ? 'grid' : 'none';
    if (!result) {
      $('#qc-filters').style.display = 'none';
      reportIndex = null;
      framePickerGroups = null;
      const empty = document.createElement('div');
      empty.className = 'qc-empty';
      empty.textContent = check?.running ? 'Đang kiểm tra…' : 'Chưa có kết quả QC.';
      box.replaceChildren(empty);
      return;
    }
    const { boxCount } = result;
    if (!preview && reportIndex?.report !== report) reportIndex = indexReport(report);
    const index = preview?.index ?? reportIndex;
    const { issueCount, nHigh, nMed, nLow, typeCounts } = index;
    const frames = index.groups ??= [...index.byFrame.values()].sort((a, b) => a.frame - b.frame);
    $('#qc-filters').style.display = issueCount ? 'block' : 'none';
    const pick = $('#qc-frame-pick');
    if (framePickerGroups !== frames && (!preview || document.activeElement !== pick)) {
      pick.innerHTML = '<option value="">Tất cả frame có lỗi</option>' +
        frames.map(({ frame, issues }) =>
          `<option value="${frame}">Frame ${frame} (${issues.length} lỗi)</option>`).join('');
      framePickerGroups = frames;
    }
    if (pick.value !== state.selectedFrame) pick.value = state.selectedFrame;
    $('#qc-expand-all').checked = state.expandAllFrames;

    $('#m-total-box').textContent = boxCount;
    $('#m-total-err').textContent = issueCount;
    $('#m-error-label').textContent = preview ? 'Lỗi đã thấy' : 'Tổng lỗi';
    $('#m-high').textContent = nHigh;
    $('#m-med').textContent = nMed;
    $('#m-low').textContent = nLow;
    $('#m-err-box').className = 'qc-metric qc-metric-btn ' + (issueCount ? (nHigh > 0 ? 'high' : 'med') : preview ? '' : 'ok')
      + (state.filterSev === 'all' ? ' active-sev' : '');
    $('#m-high-box').classList.toggle('active-sev', state.filterSev === 'high');
    $('#m-med-box').classList.toggle('active-sev', state.filterSev === 'medium');
    $('#m-low-box').classList.toggle('active-sev', state.filterSev === 'low');

    // Severity chips
    const sevChips = $('#qc-sev-chips');
    const sevDefs = [
      ['all', `Tất cả mức (${issueCount})`, ''],
      ['high', `Nghiêm trọng (${nHigh})`, '#dc2626'],
      ['medium', `Cảnh báo (${nMed})`, '#d97706'],
      ['low', `Lưu ý (${nLow})`, '#0284c7'],
    ];
    sevChips.innerHTML = sevDefs
      .filter(([k]) => k === 'all' || (k === 'high' ? nHigh : k === 'medium' ? nMed : nLow) > 0)
      .map(([k, lbl, col]) =>
        `<button type="button" class="qc-chip ${state.filterSev === k ? 'active' : ''}" data-sev="${k}">` +
        `${col ? `<span class="dot" style="background:${col}"></span>` : ''}${lbl}</button>`)
      .join('');
    sevChips.querySelectorAll('.qc-chip').forEach((btn) => {
      btn.onclick = () => {
        if (state.filterSev === btn.dataset.sev) return;
        state.filterSev = btn.dataset.sev;
        resetResultPage();
        renderResults();
      };
    });

    // Type chips
    const chips = $('#qc-type-chips');
    chips.innerHTML = `<button class="qc-chip ${state.filterType === 'all' ? 'active' : ''}" data-type="all">Tất cả (${issueCount})</button>` +
      [...typeCounts].map(([t, cnt]) => {
        const meta = QC.ISSUE_META[t] || { label: t, color: '#64748b' };
        return `<button class="qc-chip ${state.filterType === t ? 'active' : ''}" data-type="${esc(t)}"><span class="dot" style="background:${meta.color}"></span>${esc(meta.label)} (${cnt})</button>`;
      }).join('');
    chips.querySelectorAll('.qc-chip').forEach((btn) => {
      btn.onclick = () => {
        if (state.filterType === btn.dataset.type) return;
        state.filterType = btn.dataset.type;
        resetResultPage();
        renderResults();
      };
    });

    if (!issueCount && preview) {
      box.innerHTML = '<div class="qc-empty">Chưa có lỗi LiDAR trong các frame đã xử lý.</div>';
      return;
    }
    if (!issueCount) {
      box.innerHTML = check.dismissedCount
        ? `<div class="qc-empty">Đã bỏ qua ${check.dismissedCount} lỗi. Danh sách lượt QC này đã trống.</div>`
        : `<div class="qc-empty"><b>Không phát hiện lỗi nào</b> trong ${boxCount} cuboid (đếm điểm LiDAR: ${report.hasPointCloud ? 'có' : 'không'}).</div>`;
      return;
    }
    const groups = getFilteredFrames(index);
    if (groups.length === 0) {
      box.innerHTML = `<div class="qc-empty">Không có lỗi khớp bộ lọc hiện tại${state.frameMode === 'current' && state.currentCvatFrame != null ? ` (Frame ${state.currentCvatFrame})` : ''}.</div>`;
      return;
    }
    renderFramePage(check, groups);
  }

  // ---------------- MÀN HÌNH RỘNG ĐỐI CHIẾU 3D LIDAR <-> ẢNH 2D
  const cmpState = { check: null, report: null, idx: 0, mode: '3d', azim: -0.65, elev: 0.48, dragging: false, lastX: 0 };

  function drawLidar3dProofCanvas(canvas, item) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.fillStyle = '#0b0f17';
    ctx.fillRect(0, 0, W, H);

    const v = item?.verification_2d || {};
    const cub = v.cuboid_3d;
    const patch = v.lidar_patch;
    if (!cub) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '13px ui-monospace, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('Không có tọa độ cuboid 3D cho mục này.', W / 2, H / 2);
      return;
    }

    const yaw = cub.rot?.[2] || 0;
    const [dx, dy, dz] = cub.size || [4, 2, 1.5];
    const maxDim = Math.max(dx, dy, dz, 3.5);
    const radius = Math.max(maxDim * 1.45, 7.5);
    const isBev = cmpState.mode === 'bev';
    const az = isBev ? -yaw : cmpState.azim - yaw;
    const el = isBev ? Math.PI / 2 - 0.001 : cmpState.elev;

    const ca = Math.cos(az), sa = Math.sin(az);
    const ce = Math.cos(el), se = Math.sin(el);
    const scale = Math.min(W, H) / (radius * 2.15);

    const proj = (x, y, z) => {
      // Xoay quanh trục Z bằng az, rồi nghiêng theo góc nâng el
      const rx = ca * x - sa * y;
      const ry = sa * x + ca * y;
      const sx = W / 2 + rx * scale;
      const sy = H / 2 - (ry * se + z * ce) * scale;
      return [sx, sy, ry * ce - z * se];
    };

    // Lưới nền 2m quanh cuboid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    const gridR = 8;
    const zFloor = -dz / 2;
    ctx.beginPath();
    for (let g = -gridR; g <= gridR; g += 2) {
      const a = proj(g, -gridR, zFloor), b = proj(g, gridR, zFloor);
      ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      const c = proj(-gridR, g, zFloor), d = proj(gridR, g, zFloor);
      ctx.moveTo(c[0], c[1]); ctx.lineTo(d[0], d[1]);
    }
    ctx.stroke();

    // Điểm LiDAR xung quanh
    if (patch?.aroundPts?.length) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.48)';
      for (let i = 0; i < patch.aroundPts.length; i += 3) {
        const [sx, sy] = proj(patch.aroundPts[i], patch.aroundPts[i + 1], patch.aroundPts[i + 2]);
        if (sx >= 0 && sx <= W && sy >= 0 && sy <= H) ctx.fillRect(sx - 1, sy - 1, 2, 2);
      }
    }

    // 8 đỉnh cuboid (tọa độ cục bộ quanh tâm cuboid, xoay theo yaw)
    const cyaw = Math.cos(yaw), syaw = Math.sin(yaw);
    const hx = dx / 2, hy = dy / 2, hz = dz / 2;
    const localCorners = [
      [hx, hy, -hz], [-hx, hy, -hz], [-hx, -hy, -hz], [hx, -hy, -hz],
      [hx, hy, hz], [-hx, hy, hz], [-hx, -hy, hz], [hx, -hy, hz],
    ];
    const pts2d = localCorners.map(([lx, ly, lz]) => proj(cyaw * lx - syaw * ly, syaw * lx + cyaw * ly, lz));
    const otherEdges = [[1, 2], [2, 3], [5, 6], [6, 7], [1, 5], [2, 6], [0, 1], [3, 2], [4, 5], [7, 6]];
    const frontEdges = [[0, 3], [3, 7], [7, 4], [4, 0]];

    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const [i, j] of otherEdges) {
      ctx.moveTo(pts2d[i][0], pts2d[i][1]);
      ctx.lineTo(pts2d[j][0], pts2d[j][1]);
    }
    ctx.stroke();

    // Mặt đầu xe (đỏ) + mũi tên hướng đầu xe (+x)
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (const [i, j] of frontEdges) {
      ctx.moveTo(pts2d[i][0], pts2d[i][1]);
      ctx.lineTo(pts2d[j][0], pts2d[j][1]);
    }
    ctx.stroke();
    const o0 = proj(0, 0, 0);
    const tip = proj(cyaw * (hx + 1.2), syaw * (hx + 1.2), 0);
    ctx.beginPath();
    ctx.moveTo(o0[0], o0[1]);
    ctx.lineTo(tip[0], tip[1]);
    ctx.stroke();

    // Điểm LiDAR NẰM TRONG cuboid (nổi bật màu xanh ngọc sáng)
    if (patch?.insidePts?.length) {
      for (let i = 0; i < patch.insidePts.length; i += 3) {
        const [sx, sy] = proj(patch.insidePts[i], patch.insidePts[i + 1], patch.insidePts[i + 2]);
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(sx, sy, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(sx - 1, sy - 1, 2, 2);
      }
    }

    // Nhãn góc trên
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.fillRect(10, 10, 215, 24);
    ctx.strokeStyle = 'rgba(249, 115, 22, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(10, 10, 215, 24);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 11px ui-monospace, Consolas, monospace';
    ctx.textAlign = 'left';
    const nIn = patch?.insideCount ?? item.details?.points ?? '?';
    ctx.fillText(`Trong box: ${nIn} điểm · ${isBev ? 'BEV' : 'Kéo để xoay 3D'}`, 18, 26);
  }

  function closeCompareModal() {
    $('#qc-compare-modal').hidden = true;
  }

  function renderCompareModal() {
    const modal = $('#qc-compare-modal');
    const sup = cmpState.report?.suppressedBy2d || [];
    if (!sup.length) { closeCompareModal(); return; }
    cmpState.idx = Math.max(0, Math.min(cmpState.idx, sup.length - 1));
    const item = sup[cmpState.idx];
    const v = item.verification_2d || {};
    const cub = v.cuboid_3d;
    const idTxt = item.track_id != null ? `Track #${item.track_id} · Shape #${item.shape_id}` : `Shape #${item.shape_id}`;
    const confPct = Math.round(Number(v.conf || 0) * 100);
    const iouStr = Number(v.iou_2d || 0).toFixed(2);

    $('#qc-cmp-sub').textContent = `Frame ${item.frame} · ${item.label} · ${idTxt}`;
    $('#qc-cmp-counter').textContent = `${cmpState.idx + 1} / ${sup.length}`;
    $('#qc-cmp-prev').disabled = cmpState.idx === 0;
    $('#qc-cmp-next').disabled = cmpState.idx >= sup.length - 1;
    $('#qc-cmp-view-3d').classList.toggle('active', cmpState.mode === '3d');
    $('#qc-cmp-view-bev').classList.toggle('active', cmpState.mode === 'bev');

    drawLidar3dProofCanvas($('#qc-cmp-3d-canvas'), item);
    const nIn = v.lidar_patch?.insideCount ?? item.details?.points ?? '?';
    const dimTxt = cub ? `${cub.size[0].toFixed(1)}×${cub.size[1].toFixed(1)}×${cub.size[2].toFixed(1)} m` : '—';
    const distTxt = cub?.dist_m != null ? `${cub.dist_m} m` : '—';
    $('#qc-cmp-3d-meta').innerHTML = `
      <span><i class="qc-leg-swatch orange"></i>Khung Cuboid 3D (${dimTxt})</span>
      <span><i class="qc-leg-swatch cyan"></i>Điểm LiDAR trong box: <b>${nIn}</b></span>
      <span>Cách xe LiDAR: <b>${distTxt}</b></span>`;

    $('#qc-cmp-2d-head').textContent = `2. Ảnh Camera 2D (${v.camera || 'CAM'})`;
    $('#qc-cmp-iou-pill').textContent = `IoU 2D: ${iouStr}`;
    const imgEl = $('#qc-cmp-2d-img');
    imgEl.src = v.wide_data_url || v.crop_data_url || '';
    $('#qc-cmp-2d-legend').innerHTML = `
      <span><i class="qc-leg-swatch orange-dash"></i><b>Khung cam (nét đứt)</b> = Cuboid 3D chiếu xuống ảnh 2D</span>
      <span><i class="qc-leg-swatch green"></i><b>Khung xanh lá</b> = AI YOLO 2D thấy <b>${esc(v.coco_class || 'vật thể')} (${confPct}%)</b></span>`;

    $('#qc-cmp-explain').innerHTML =
      `Hai khung chồng khít nhau (<b>IoU 2D = ${iouStr}</b>) → chứng minh vật thể <b>có thật trên ảnh 2D</b> dù LiDAR chỉ bắt được ${nIn} điểm, nên cảnh báo ít điểm được bỏ qua.`;

    modal.hidden = false;
  }

  function openCompareModal(check, report, idx) {
    cmpState.check = check;
    cmpState.report = report;
    cmpState.idx = idx;
    cmpState.mode = '3d';
    cmpState.azim = -0.65;
    cmpState.elev = 0.48;
    renderCompareModal();
  }

  $('#qc-cmp-close').onclick = closeCompareModal;
  $('#qc-cmp-ok').onclick = closeCompareModal;
  $('#qc-compare-modal').onclick = (e) => {
    if (e.target === $('#qc-compare-modal')) closeCompareModal();
  };
  $('#qc-cmp-prev').onclick = () => { cmpState.idx--; renderCompareModal(); };
  $('#qc-cmp-next').onclick = () => { cmpState.idx++; renderCompareModal(); };
  $('#qc-cmp-view-3d').onclick = () => { cmpState.mode = '3d'; renderCompareModal(); };
  $('#qc-cmp-view-bev').onclick = () => { cmpState.mode = 'bev'; renderCompareModal(); };

  const cmpCanvas = $('#qc-cmp-3d-canvas');
  cmpCanvas.addEventListener('pointerdown', (e) => {
    if (cmpState.mode !== '3d') return;
    cmpState.dragging = true;
    cmpState.lastX = e.clientX;
    cmpCanvas.setPointerCapture(e.pointerId);
  });
  cmpCanvas.addEventListener('pointermove', (e) => {
    if (!cmpState.dragging) return;
    cmpState.azim += (e.clientX - cmpState.lastX) * 0.012;
    cmpState.lastX = e.clientX;
    const item = cmpState.report?.suppressedBy2d?.[cmpState.idx];
    if (item) drawLidar3dProofCanvas(cmpCanvas, item);
  });
  cmpCanvas.addEventListener('pointerup', () => { cmpState.dragging = false; });
  cmpCanvas.addEventListener('pointercancel', () => { cmpState.dragging = false; });

  $('#qc-cmp-inspect').onclick = async () => {
    const item = cmpState.report?.suppressedBy2d?.[cmpState.idx];
    const check = cmpState.check;
    if (!item || !check) return;
    closeCompareModal();
    if (check.jobUrl) {
      const url = new URL(check.jobUrl);
      url.searchParams.set('frame', String(item.frame));
      window.open(url.href, '_blank', 'noopener');
      return;
    }
    const res = await bridge('INSPECT', {
      frame: item.frame, shapeId: item.shape_id, trackId: item.track_id, clientId: item.details?.client_id,
    });
    if (res?.ok) {
      updateCurrentFrame(item.frame);
      setStatus(res.message || `Đã mở Frame ${item.frame}`, res.focused ? 'ok' : '');
    }
  };
  $('#qc-cmp-restore').onclick = () => {
    const sup = cmpState.report?.suppressedBy2d;
    const check = cmpState.check;
    if (!sup?.length || !check) return;
    const removed = sup.splice(cmpState.idx, 1)[0];
    if (!removed) return;
    const restored = { ...removed };
    delete restored.verification_2d;
    cmpState.report.issues.push(restored);
    cmpState.report.issues = QC.sortIssues(cmpState.report.issues);
    if (cmpState.report.vision2dStats) cmpState.report.vision2dStats.suppressed = sup.length;
    reportIndex = null;
    updateResultControls();
    renderResults();
    setCheckStatus(check, `Đã khôi phục lỗi ít điểm ở frame ${restored.frame} về danh sách chính.`, 'ok');
    if (sup.length) renderCompareModal();
    else closeCompareModal();
  };
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#qc-compare-modal').hidden) {
      e.stopPropagation();
      closeCompareModal();
    }
  }, true);

  function renderVision2dSummary(check, report, container) {
    const sup = report.suppressedBy2d || [];
    const warn = report.vision2dWarning || '';
    const stats = report.vision2dStats;
    let html = '';
    if (warn) {
      html += `<div class="qc-v2d-warn">${esc(warn)}</div>`;
    }
    if (sup.length) {
      const imgsNote = stats ? ` (${stats.imagesInferred} ảnh đã quét)` : '';
      html += `
        <details class="qc-v2d-details">
          <summary>Cam 2D đã xác minh &amp; bỏ qua <b>${sup.length}</b> lỗi ít điểm${imgsNote}</summary>
          <div class="qc-v2d-bar">
            <span class="qc-v2d-legend-mini"><i class="qc-leg-swatch orange-dash"></i>Cam = 3D chiếu · <i class="qc-leg-swatch green"></i>Xanh lá = AI 2D phát hiện</span>
            <button type="button" class="qc-btn primary sm" id="qc-v2d-open-wide">Mở bảng đối chiếu 3D ↔ 2D</button>
          </div>
          <div class="qc-v2d-list">
            ${sup.map((item, idx) => {
              const v = item.verification_2d || {};
              const idTxt = item.track_id != null ? `Track #${item.track_id} · Shape #${item.shape_id}` : `Shape #${item.shape_id}`;
              return `
                <div class="qc-v2d-item" data-sidx="${idx}">
                  ${v.crop_data_url ? `<img class="qc-v2d-thumb qc-v2d-compare-trigger" src="${v.crop_data_url}" alt="Crop 2D ${esc(v.camera)}" title="Bấm để mở khung đối chiếu rộng 3D ↔ 2D">` : ''}
                  <div class="qc-v2d-meta">
                    <div class="qc-badges">
                      <span class="qc-badge cls">${esc(item.label)}</span>
                      <span class="qc-badge id">Frame ${item.frame} · ${esc(idTxt)}</span>
                      <span class="qc-badge" style="background:#15803d">${esc(v.camera || 'CAM')} · ${esc(v.coco_class || '')} ${(Number(v.conf || 0) * 100).toFixed(0)}%</span>
                    </div>
                    <div class="qc-v2d-detail">IoU 2D: <b>${Number(v.iou_2d || 0).toFixed(2)}</b> · ${esc(item.message)}</div>
                    <div class="qc-issue-actions" style="margin-top:5px">
                      <button type="button" class="qc-btn primary sm qc-v2d-compare">Đối chiếu 3D ↔ 2D</button>
                      <button type="button" class="qc-btn sm qc-v2d-inspect">Soi 3D</button>
                      <button type="button" class="qc-btn sm qc-v2d-restore">Khôi phục lỗi</button>
                    </div>
                  </div>
                </div>`;
            }).join('')}
          </div>
        </details>`;
    }
    container.innerHTML = html;
    const openWideBtn = container.querySelector('#qc-v2d-open-wide');
    if (openWideBtn) openWideBtn.onclick = () => openCompareModal(check, report, 0);
    container.querySelectorAll('.qc-v2d-item').forEach((el) => {
      const idx = Number(el.dataset.sidx);
      const item = sup[idx];
      if (!item) return;
      el.querySelector('.qc-v2d-compare').onclick = () => openCompareModal(check, report, idx);
      const thumb = el.querySelector('.qc-v2d-compare-trigger');
      if (thumb) thumb.onclick = () => openCompareModal(check, report, idx);
      el.querySelector('.qc-v2d-inspect').onclick = async () => {
        if (check.jobUrl) {
          const url = new URL(check.jobUrl);
          url.searchParams.set('frame', String(item.frame));
          window.open(url.href, '_blank', 'noopener');
          return;
        }
        const res = await bridge('INSPECT', {
          frame: item.frame, shapeId: item.shape_id, trackId: item.track_id, clientId: item.details?.client_id,
        });
        if (res?.ok) {
          updateCurrentFrame(item.frame);
          setStatus(res.message || `Đã mở Frame ${item.frame}`, res.focused ? 'ok' : '');
        }
      };
      el.querySelector('.qc-v2d-restore').onclick = () => {
        const removed = sup.splice(idx, 1)[0];
        if (!removed) return;
        const restored = { ...removed };
        delete restored.verification_2d;
        report.issues.push(restored);
        report.issues = QC.sortIssues(report.issues);
        if (report.vision2dStats) report.vision2dStats.suppressed = sup.length;
        reportIndex = null;
        updateResultControls();
        renderResults();
        setCheckStatus(check, `Đã khôi phục lỗi ít điểm ở frame ${restored.frame} về danh sách chính.`, 'ok');
      };
    });
  }

  function lastPage(total, pageSize) {
    return Math.max(0, Math.ceil(total / pageSize) - 1);
  }

  function prependPageNav(container, page, total, pageSize, label, onPage) {
    if (total <= pageSize) return;
    const last = lastPage(total, pageSize);
    const start = page * pageSize + 1;
    const end = Math.min(start + pageSize - 1, total);
    const nav = document.createElement('div');
    nav.className = 'qc-page-nav';
    nav.setAttribute('role', 'group');
    nav.setAttribute('aria-label', `Phân trang ${label}`);
    nav.innerHTML = `
      <span>${start}–${end} / ${total} ${label} · Trang ${page + 1}/${last + 1}</span>
      <div class="qc-page-buttons">
        <button type="button" class="qc-btn sm" data-step="-1" ${page === 0 ? 'disabled' : ''}>‹ Trước</button>
        <button type="button" class="qc-btn sm" data-step="1" ${page === last ? 'disabled' : ''}>Sau ›</button>
      </div>`;
    nav.querySelectorAll('button').forEach((button) => {
      button.onclick = () => {
        onPage(page + Number(button.dataset.step));
        const nextButton = container.querySelector(`.qc-page-nav button[data-step="${button.dataset.step}"]:enabled`)
          || container.querySelector('.qc-page-nav button:enabled');
        nextButton?.focus({ preventScroll: true });
      };
    });
    container.prepend(nav);
  }

  function renderFramePage(check, groups) {
    const box = $('#qc-results');
    if (state.expandedFrame !== null) {
      const expanded = groups.findIndex((group) => group.frame === state.expandedFrame);
      if (expanded >= 0) state.framePage = Math.floor(expanded / FRAME_PAGE_SIZE);
    }
    state.framePage = Math.min(state.framePage, lastPage(groups.length, FRAME_PAGE_SIZE));
    const start = state.framePage * FRAME_PAGE_SIZE;
    const visible = groups.slice(start, start + FRAME_PAGE_SIZE);
    box.innerHTML = visible.map(({ frame, issues, high }) => `
      <div class="qc-frame-group" data-frame="${frame}">
        <button type="button" class="qc-frame-head" aria-controls="qc-frame-detail-${frame}" aria-expanded="false">
          <span><span class="qc-frame-arrow" aria-hidden="true">▸</span> Frame ${frame}</span>
          <span class="qc-frame-count${high ? ' high' : ''}">${issues.length} lỗi${high ? ` (${high} nghiêm trọng)` : ''}</span>
        </button>
        <div class="qc-frame-body" id="qc-frame-detail-${frame}" hidden></div>
      </div>`).join('');

    prependPageNav(box, state.framePage, groups.length, FRAME_PAGE_SIZE, 'frame', (page) => {
      resetResultPage();
      state.framePage = page;
      renderFramePage(check, groups);
      $('.qc-body').scrollTop = 0;
    });

    let openHeader = null;
    box.querySelectorAll('.qc-frame-head').forEach((header, idx) => {
      const group = visible[idx];
      const open = () => {
        openHeader = header;
        header.setAttribute('aria-expanded', 'true');
        const detail = header.nextElementSibling;
        detail.hidden = false;
        renderFrameIssues(check, group, detail);
      };
      const close = () => {
        header.setAttribute('aria-expanded', 'false');
        const detail = header.nextElementSibling;
        detail.hidden = true;
        detail.replaceChildren();
        if (openHeader === header) openHeader = null;
      };
      header.onclick = () => {
        if (state.expandAllFrames) {
          if (header.getAttribute('aria-expanded') === 'true') close();
          else open();
          return;
        }
        const wasOpen = openHeader === header;
        if (openHeader) {
          openHeader.setAttribute('aria-expanded', 'false');
          const detail = openHeader.nextElementSibling;
          detail.hidden = true;
          detail.replaceChildren();
          openHeader = null;
        }
        state.expandedFrame = wasOpen ? null : group.frame;
        state.issuePage = 0;
        if (!wasOpen) open();
      };
      if (state.expandAllFrames || state.expandedFrame === group.frame) open();
    });
    if (!state.expandAllFrames && !openHeader) {
      state.expandedFrame = null;
      state.issuePage = 0;
    }
  }

  function renderFrameIssues(check, group, detail) {
    state.issuePage = Math.min(state.issuePage, lastPage(group.issues.length, ISSUE_PAGE_SIZE));
    const start = state.issuePage * ISSUE_PAGE_SIZE;
    const issues = group.issues.slice(start, start + ISSUE_PAGE_SIZE);
    const issueHtml = (i, idx) => {
      const meta = QC.ISSUE_META[i.type] || { label: i.type, color: '#64748b', hint: '' };
      const sevLabel = i.severity === 'high' ? 'Nghiêm trọng' : i.severity === 'medium' ? 'Cảnh báo' : 'Lưu ý';
      const boxId = i.shape_id < 0 && Number.isInteger(i.details?.client_id)
        ? `Box CVAT #${i.details.client_id}` : `Shape #${i.shape_id}`;
      const idTxt = i.track_id != null ? `Track #${i.track_id} · ${boxId}` : boxId;
      const inspectHint = check.jobUrl ? 'Mở frame trong tab mới' : `Ấn đúp để soi cuboid ở Frame ${i.frame}`;
      return `
        <div class="qc-issue sev-${i.severity}" data-idx="${idx}" title="${inspectHint}">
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
                <button type="button" class="qc-btn sm qc-dismiss-btn" ${check.preview ? 'disabled title="Bỏ qua lỗi sau khi chạy QC xong"' : 'title="Ẩn thẻ lỗi trong lượt QC này"'}>Bỏ qua lỗi</button>
              </div>
            </div>
          </div>
          <div class="qc-issue-msg">${esc(i.message)}</div>
          ${meta.hint ? `<div class="qc-issue-hint">Gợi ý: ${esc(meta.hint)}</div>` : ''}
        </div>`;
    };

    detail.innerHTML = issues.map(issueHtml).join('');
    prependPageNav(detail, state.issuePage, group.issues.length, ISSUE_PAGE_SIZE, 'lỗi', (page) => {
      state.issuePage = page;
      renderFrameIssues(check, group, detail);
    });

    // Từ danh sách Jobs, Soi 3D mở riêng frame và giữ báo cáo trong tab hiện tại.
    const triggerInspect = async (item) => {
      if (!isDisplayed(check)) return;
      if (check.jobUrl) {
        const url = new URL(check.jobUrl);
        url.searchParams.set('frame', String(item.frame));
        window.open(url.href, '_blank', 'noopener');
        return;
      }
      setStatus(`Đang chuyển tới Frame ${item.frame} & inspect #${item.track_id ?? item.shape_id}…`);
      const res = await bridge('INSPECT', {
        frame: item.frame, shapeId: item.shape_id, trackId: item.track_id, clientId: item.details?.client_id,
      });
      if (!isDisplayed(check)) return;
      if (res && res.ok) {
        updateCurrentFrame(item.frame);
        setStatus(res.message || `Đã mở Frame ${item.frame}`, res.focused ? 'ok' : '');
      } else {
        setStatus((res && res.message) || 'Không điều khiển được CVAT (hãy kiểm tra lại trang job)', 'err');
      }
    };
    detail.querySelectorAll('.qc-issue').forEach((el) => {
      const item = issues[Number(el.dataset.idx)];
      if (!check.jobUrl) {
        el.ondblclick = (e) => {
          if (e.target.closest('.qc-issue-actions')) return;
          e.preventDefault();
          triggerInspect(item);
        };
      }
      el.querySelector('.qc-inspect-btn').onclick = () => triggerInspect(item);
      el.querySelector('.qc-dismiss-btn').onclick = () => dismissIssue(item);
    });
  }

  // Frame filter controls
  $$('#qc-frame-seg button').forEach((btn) => {
    btn.onclick = async () => {
      const check = syncPanelCheck();
      if (!check || btn.hidden) return;
      $$('#qc-frame-seg button').forEach((b) => b.classList.toggle('active', b === btn));
      state.frameMode = btn.dataset.fmode;
      state.selectedFrame = '';
      resetResultPage();
      if (state.frameMode === 'current') {
        const st = await bridge('GET_STATE');
        if (!isDisplayed(check)) return;
        if (st?.ok) updateCurrentFrame(st.frame);
      }
      renderResults();
    };
  });
  $('#qc-frame-pick').onchange = (e) => {
    state.selectedFrame = e.target.value;
    resetResultPage();
    if (state.selectedFrame !== '') {
      state.frameMode = 'all';
      $$('#qc-frame-seg button').forEach((b) => b.classList.toggle('active', b.dataset.fmode === 'all'));
    }
    renderResults();
  };
  $('#qc-frame-pick').onblur = () => {
    if (state.check?.preview && framePickerGroups !== state.check.preview.index.groups) renderResults();
  };
  $('#qc-expand-all').onchange = (e) => {
    state.expandAllFrames = e.target.checked;
    if (!state.expandAllFrames) state.expandedFrame = null;
    renderResults();
  };
  $$('.qc-metric-btn').forEach((btn) => {
    btn.onclick = () => {
      const target = btn.dataset.sev;
      state.filterSev = (state.filterSev === target && target !== 'all') ? 'all' : target;
      resetResultPage();
      renderResults();
    };
  });

  // Theo dõi frame hiện tại khi người dùng lướt frame trên CVAT
  setInterval(async () => {
    if (!panel.classList.contains('open')) return;
    const check = syncPanelCheck();
    if (!check || check.jobUrl) return;
    const st = await bridge('GET_STATE');
    if (!isDisplayed(check)) return;
    if (st?.ok && updateCurrentFrame(st.frame) && state.frameMode === 'current' && (check.preview || check.report?.issues.length)) {
      resetResultPage();
      renderResults();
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
  $('#qc-exp-json').onclick = () => {
    const check = syncPanelCheck();
    if (!check?.report || check.preview) return;
    const { report } = check;
    const { jobId, profile, boxCount, issues } = report;
    downloadFile(
      `qc_job${jobId}_${profile}.json`,
      JSON.stringify({ job: jobId, profile, total_cuboids: boxCount, issues }, null, 2),
      'application/json',
    );
  };
  $('#qc-exp-csv').onclick = () => {
    const check = syncPanelCheck();
    if (!check?.report || check.preview) return;
    const { report } = check;
    const { jobId, profile, issues } = report;
    const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
    const rows = [['frame', 'shape_id', 'track_id', 'class', 'type', 'severity', 'message'].join(',')]
      .concat(issues.map((i) => [i.frame, i.shape_id, i.track_id ?? '', q(i.label), i.type, i.severity, q(i.message)].join(',')));
    downloadFile(`qc_job${jobId}_${profile}.csv`, '\ufeff' + rows.join('\n'), 'text/csv');
  };

  function syncV2dSlidersUI(profile) {
    if (profile) {
      const c2d = QC.camera2dSettings(profile);
      $('#qc-verify-2d').checked = c2d.enabled;
      $('#qc-v2d-conf').value = String(Math.min(0.80, Math.max(0.05, c2d.min_conf)));
      $('#qc-v2d-iou').value = String(Math.min(0.60, Math.max(0.10, c2d.min_iou_2d)));
    }
    const on = $('#qc-verify-2d').checked;
    const confVal = Number($('#qc-v2d-conf').value) || 0.15;
    const iouVal = Number($('#qc-v2d-iou').value) || 0.25;
    $('#qc-v2d-conf-val').textContent = `${Math.round(confVal * 100)}%`;
    $('#qc-v2d-iou-val').textContent = iouVal.toFixed(2);
    $('#qc-v2d-conf').disabled = !on;
    $('#qc-v2d-iou').disabled = !on;
    $('#qc-v2d-sliders').classList.toggle('is-disabled', !on);
    const badge = $('#qc-v2d-badge');
    if (badge) {
      badge.textContent = on ? `Bật · ${Math.round(confVal * 100)}%` : 'Tắt';
      badge.classList.toggle('on', on);
    }
  }
  $('#qc-verify-2d').onchange = () => syncV2dSlidersUI();
  $('#qc-v2d-conf').oninput = () => syncV2dSlidersUI();
  $('#qc-v2d-iou').oninput = () => syncV2dSlidersUI();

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
    const active = all[state.activeName];
    syncV2dSlidersUI(active);
    renderFloatingStatus(active);
  }

  $('#qc-prof-select').onchange = (e) => {
    state.activeName = e.target.value;
    $('#qc-active-pill').textContent = state.activeName;
    localStorage.setItem(ACTIVE_KEY, state.activeName);
    const active = getActiveProfile();
    syncV2dSlidersUI(active);
    renderFloatingStatus(active);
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
    const sunken = QC.sunkenSettings(d);
    $('#pe-sunken-on').checked = sunken.enabled;
    $('#pe-sunken-depth').value = sunken.min_depth_m;
    $('#pe-sunken-corners').value = sunken.min_corners;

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
    $('#pe-hd-reference').value = d.heading.reference_frame ?? 'lidar';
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
    const cam2d = QC.camera2dSettings(d);
    $('#pe-cam2d-on').checked = cam2d.enabled;
    $('#pe-cam2d-conf').value = cam2d.min_conf;
    $('#pe-cam2d-iou').value = cam2d.min_iou_2d;
  }

  function renderClassTable() {
    const gKeys = Object.keys(state.draft.groups || {});
    const tb = $('#pe-cls-body');
    tb.innerHTML = Object.entries(state.draft.classes).map(([k, c]) => `
      <tr data-cls="${esc(k)}">
        <td><textarea class="c-name" rows="1" spellcheck="false" aria-label="Tên class">${esc(k)}</textarea></td>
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
    const sunken = QC.sunkenSettings(state.draft);
    const minDepth = $('#pe-sunken-depth').valueAsNumber;
    const minCorners = $('#pe-sunken-corners').valueAsNumber;
    out.sunken = {
      enabled: $('#pe-sunken-on').checked,
      min_depth_m: Number.isFinite(minDepth) ? minDepth : sunken.min_depth_m,
      min_corners: Number.isInteger(minCorners) && minCorners >= 1 && minCorners <= 4 ? minCorners : sunken.min_corners,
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
      reference_frame: $('#pe-hd-reference').value,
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
    const prevCam2d = QC.camera2dSettings(state.draft);
    const c2dConf = $('#pe-cam2d-conf').valueAsNumber;
    const c2dIou = $('#pe-cam2d-iou').valueAsNumber;
    out.camera_2d_verify = {
      enabled: $('#pe-cam2d-on').checked,
      min_conf: Number.isFinite(c2dConf) ? c2dConf : prevCam2d.min_conf,
      min_iou_2d: Number.isFinite(c2dIou) ? c2dIou : prevCam2d.min_iou_2d,
      min_box_px: prevCam2d.min_box_px,
      ...(Array.isArray(state.draft?.camera_2d_verify?.verify_classes)
        ? { verify_classes: state.draft.camera_2d_verify.verify_classes }
        : {}),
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
    state.activeName = DEFAULT_PROFILE;
    refreshProfileSelectors();
    loadDraftIntoEditor(state.activeName);
    setStatus(`Đã xóa profile '${name}'`, 'ok');
  };

  // ---------------- TẠO PROFILE TỰ ĐỘNG TỪ GUIDELINE (AI · GEMINI BYOK + COPY PROMPT)
  function loadAiSettings() {
    try {
      if (chrome?.storage?.local) {
        chrome.storage.local.get([GEMINI_KEY_STORAGE, GEMINI_MODEL_STORAGE], (items) => {
          if (items?.[GEMINI_KEY_STORAGE]) $('#ai-gemini-key').value = items[GEMINI_KEY_STORAGE];
          const savedModel = items?.[GEMINI_MODEL_STORAGE];
          const sel = $('#ai-gemini-model');
          if (savedModel && [...sel.options].some((o) => o.value === savedModel)) {
            sel.value = savedModel;
          } else {
            sel.value = GuidelineAI?.DEFAULT_GEMINI_MODEL || 'gemini-3.5-flash-lite';
          }
        });
      }
    } catch (_) {}
  }
  function saveAiSettings() {
    try {
      if (chrome?.storage?.local) {
        chrome.storage.local.set({
          [GEMINI_KEY_STORAGE]: $('#ai-gemini-key').value.trim(),
          [GEMINI_MODEL_STORAGE]: $('#ai-gemini-model').value,
        });
      }
    } catch (_) {}
  }
  loadAiSettings();
  $('#ai-gemini-key').onchange = saveAiSettings;
  $('#ai-gemini-model').onchange = saveAiSettings;
  $('#ai-key-clear').onclick = () => {
    $('#ai-gemini-key').value = '';
    saveAiSettings();
    setStatus('Đã xóa Gemini API Key khỏi máy.', 'ok');
  };

  $('#ai-doc-pick').onclick = () => $('#ai-doc-file').click();
  $('#ai-doc-file').onchange = async (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file || !GuidelineAI) return;
    $('#ai-doc-status').textContent = 'Đang đọc tài liệu…';
    try {
      state.aiDoc = await GuidelineAI.readGuidelineFile(file, QC.readZip);
      const kb = Math.max(1, Math.round(state.aiDoc.sizeBytes / 1024));
      $('#ai-doc-status').textContent = state.aiDoc.isPdf
        ? `${state.aiDoc.name} (PDF · ${kb} KB)`
        : `${state.aiDoc.name} (${state.aiDoc.text.length.toLocaleString()} ký tự)`;
      setStatus(`Đã nạp tài liệu '${state.aiDoc.name}'.`, 'ok');
    } catch (err) {
      state.aiDoc = null;
      $('#ai-doc-status').textContent = 'Lỗi đọc tài liệu';
      setStatus(`Lỗi đọc file Guideline: ${err.message}`, 'err');
    }
  };

  function renderAiReview(result) {
    state.aiResult = result;
    const box = $('#ai-review-box');
    if (!result) {
      box.hidden = true;
      box.replaceChildren();
      return;
    }
    const { profile, extractions, errors } = result;
    const clsCount = Object.keys(profile.classes || {}).length;
    const grpCount = Object.keys(profile.groups || {}).length;
    const badgeHtml = errors.length
      ? `<span class="qc-badge sev-high">Cần chỉnh ${errors.length} lỗi</span>`
      : `<span class="qc-badge" style="background:#15803d">Hợp lệ 100%</span>`;

    const extRows = (extractions || []).slice(0, 40).map((ex) => {
      const isDoc = ex.status === 'from_doc';
      const cls = isDoc ? 'from-doc' : 'assumed';
      const tag = isDoc ? 'Từ Guideline' : ex.status === 'inferred' ? 'Suy luận' : 'Mặc định';
      return `
        <div class="qc-ai-cite ${cls}">
          <div class="qc-ai-cite-top">
            <code>${esc(ex.field)}</code>
            <span class="qc-ai-tag ${cls}">${tag}</span>
          </div>
          <div class="qc-ai-cite-val">${esc(ex.value)}</div>
          ${ex.quote ? `<div class="qc-ai-cite-quote">“${esc(ex.quote)}”</div>` : ''}
        </div>`;
    }).join('');

    box.hidden = false;
    box.innerHTML = `
      <div class="qc-ai-review-head">
        <div><b>${esc(profile.profile)}</b> · ${clsCount} class · ${grpCount} nhóm</div>
        ${badgeHtml}
      </div>
      ${errors.length ? `<div class="qc-v2d-warn">${errors.map(esc).join('<br>')}</div>` : ''}
      ${extRows ? `<div class="qc-ai-cites">${extRows}</div>` : ''}
      <div class="qc-row" style="margin-top:8px">
        <button type="button" class="qc-btn primary sm" id="ai-apply-save">Lưu &amp; Mở trong trình sửa</button>
        <button type="button" class="qc-btn sm" id="ai-export-cli">Xuất JSON cho CLI</button>
      </div>
      <div class="qc-disp-note" style="margin-top:6px">
        Để dùng chung trên Python CLI: chạy <code>python scripts/import_profile.py ${esc(profile.profile)}.json</code>
      </div>`;

    $('#ai-apply-save').onclick = () => {
      const errs = QC.validateProfile(profile);
      if (errs.length) {
        state.draft = clone(profile);
        loadDraftIntoEditor(state.activeName);
        state.draft = clone(profile);
        $('#pe-name').value = profile.profile;
        setStatus(`Đã nạp nháp vào trình sửa (cần sửa: ${errs[0]}).`, 'err');
        return;
      }
      state.customs[profile.profile] = clone(profile);
      saveCustoms();
      state.activeName = profile.profile;
      refreshProfileSelectors();
      loadDraftIntoEditor(profile.profile);
      renderAssumptions();
      setStatus(`Đã tạo, lưu & áp dụng profile '${profile.profile}' từ Guideline!`, 'ok');
    };
    $('#ai-export-cli').onclick = () => {
      downloadFile(`${profile.profile}.json`, JSON.stringify(profile, null, 2) + '\n', 'application/json');
      setStatus(`Đã xuất ${profile.profile}.json — dùng python scripts/import_profile.py để đưa vào CLI.`, 'ok');
    };
  }

  $('#ai-run-gemini').onclick = async () => {
    if (!GuidelineAI) return;
    if (!state.aiDoc) {
      setStatus('Hãy chọn file Guideline (.pdf / .docx / .md) trước.', 'err');
      return;
    }
    const apiKey = $('#ai-gemini-key').value.trim();
    if (!apiKey) {
      setStatus('Hãy nhập Gemini API Key (hoặc dùng Cách 2: Copy Prompt không cần key).', 'err');
      return;
    }
    saveAiSettings();
    const btn = $('#ai-run-gemini');
    btn.disabled = true;
    setStatus('Đang gửi tài liệu Guideline tới Gemini API để trích xuất Profile…');
    try {
      const { text, usedModel } = await GuidelineAI.callGeminiBackground({
        apiKey,
        model: $('#ai-gemini-model').value,
        doc: state.aiDoc,
      });
      $('#ai-paste-json').value = text;
      const result = GuidelineAI.normalizeAiOutput(text, state.aiDoc.name);
      renderAiReview(result);
      setStatus(`Gemini (${usedModel}) đã sinh xong profile '${result.profile.profile}' (${Object.keys(result.profile.classes).length} class). Hãy kiểm tra rồi bấm Lưu.`, 'ok');
    } catch (err) {
      setStatus(`Lỗi Gemini API: ${err.message}`, 'err');
    } finally {
      btn.disabled = false;
    }
  };

  $('#ai-copy-prompt').onclick = async () => {
    if (!GuidelineAI) return;
    const prompt = GuidelineAI.buildCopyPrompt(state.aiDoc);
    try {
      await navigator.clipboard.writeText(prompt);
      setStatus(
        state.aiDoc?.isPdf
          ? `Đã copy Prompt chuẩn! Hãy đính kèm file "${state.aiDoc.name}" + dán Prompt vào ChatGPT/Gemini Web.`
          : 'Đã copy Prompt chuẩn kèm nội dung Guideline! Dán vào ChatGPT / Gemini / Claude Web rồi dán JSON kết quả vào ô dưới.',
        'ok',
      );
    } catch (_) {
      $('#ai-paste-json').value = prompt;
      $('#ai-paste-json').select();
      setStatus('Không truy cập được clipboard tự động — Prompt đã đặt sẵn trong ô text để bạn Ctrl+C.', '');
    }
  };

  $('#ai-parse-paste').onclick = () => {
    if (!GuidelineAI) return;
    try {
      const raw = $('#ai-paste-json').value;
      const result = GuidelineAI.normalizeAiOutput(raw, state.aiDoc?.name || '');
      renderAiReview(result);
      setStatus(`Đã phân tích JSON thành profile '${result.profile.profile}' (${Object.keys(result.profile.classes).length} class).`, result.errors.length ? 'err' : 'ok');
    } catch (err) {
      setStatus(`Lỗi phân tích JSON AI: ${err.message}`, 'err');
    }
  };

  // ---------------- tùy chỉnh hiển thị CVAT (Dark Mode + màu chấm 3D cục bộ)
  let displayPrefs = { ...DEFAULT_DISPLAY_PREFS };

  function loadDisplayPrefs() {
    try {
      const saved = JSON.parse(localStorage.getItem(DISPLAY_PREFS_KEY) || '{}');
      const obj = saved && typeof saved === 'object' ? saved : {};
      const legacyDark = typeof obj.darkMode === 'boolean' ? obj.darkMode : false;
      const prefs = {
        ...DEFAULT_DISPLAY_PREFS,
        ...obj,
        uiTheme: obj.uiTheme === 'retro8bit' ? 'retro8bit' : 'minimal',
        cvatDarkMode: typeof obj.cvatDarkMode === 'boolean' ? obj.cvatDarkMode : legacyDark,
        toolDarkMode: typeof obj.toolDarkMode === 'boolean' ? obj.toolDarkMode : legacyDark,
      };
      delete prefs.darkMode;
      return prefs;
    } catch (_) {
      return { ...DEFAULT_DISPLAY_PREFS };
    }
  }

  function renderDisplayForm() {
    $$('.qc-theme-option').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.theme === displayPrefs.uiTheme);
    });
    $('#disp-cvat-dark-on').checked = !!displayPrefs.cvatDarkMode;
    $('#disp-tool-dark-on').checked = !!displayPrefs.toolDarkMode;
    $('#disp-tool-dark-on').disabled = false;
    $('#disp-tool-dark-row').classList.remove('qc-muted-row');
    $('#disp-cuboid-on').checked = !!displayPrefs.cuboidDotEnabled;
    $('#disp-cuboid-color').value = displayPrefs.cuboidDotColor;
    $('#disp-cuboid-hex').textContent = String(displayPrefs.cuboidDotColor).toUpperCase();
    $('#disp-cuboid-size').value = String(displayPrefs.cuboidDotSize);
    $('#disp-cuboid-size-val').textContent = `${displayPrefs.cuboidDotSize} px`;
    $('#disp-lidar-on').checked = !!displayPrefs.lidarDotEnabled;
    $('#disp-lidar-color').value = displayPrefs.lidarDotColor;
    $('#disp-lidar-hex').textContent = String(displayPrefs.lidarDotColor).toUpperCase();
    $('#disp-lidar-size').value = String(displayPrefs.lidarDotSize);
    $('#disp-lidar-size-val').textContent = `${displayPrefs.lidarDotSize} px`;
    $('#disp-dist-hud-on').checked = !!displayPrefs.showDistanceHud;
    $('#disp-dist-3d-on').checked = !!displayPrefs.showDistance3d;
    $('#disp-cam2d-on').checked = !!displayPrefs.showCamera2d;
    $$('.qc-swatches[data-target="cuboid"] .qc-swatch').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.color.toLowerCase() === String(displayPrefs.cuboidDotColor).toLowerCase());
    });
    $$('.qc-swatches[data-target="lidar"] .qc-swatch').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.color.toLowerCase() === String(displayPrefs.lidarDotColor).toLowerCase());
    });
  }

  async function applyDisplayPrefs({ save = false } = {}) {
    if (save) localStorage.setItem(DISPLAY_PREFS_KEY, JSON.stringify(displayPrefs));
    document.documentElement.classList.toggle('qc-cvat-dark', !!displayPrefs.cvatDarkMode);
    root.classList.toggle('qc-tool-dark', !!displayPrefs.toolDarkMode);
    root.classList.toggle('qc-theme-8bit', displayPrefs.uiTheme === 'retro8bit');
    renderDisplayForm();

    const any3d = displayPrefs.cuboidDotEnabled || displayPrefs.lidarDotEnabled;
    const anyDark = displayPrefs.cvatDarkMode || displayPrefs.toolDarkMode;
    const statusEl = $('#disp-status');
    const res = await bridge('SET_DISPLAY', {
      cuboidDotEnabled: displayPrefs.cuboidDotEnabled,
      cuboidDotColor: displayPrefs.cuboidDotColor,
      cuboidDotSize: Number(displayPrefs.cuboidDotSize),
      lidarDotEnabled: displayPrefs.lidarDotEnabled,
      lidarDotColor: displayPrefs.lidarDotColor,
      lidarDotSize: Number(displayPrefs.lidarDotSize),
      showDistanceHud: displayPrefs.showDistanceHud,
      showDistance3d: displayPrefs.showDistance3d,
      showCamera2d: displayPrefs.showCamera2d,
    });

    if (!any3d && !anyDark) {
      statusEl.textContent = 'Đang dùng hiển thị mặc định (sáng).';
    } else if (!any3d && anyDark) {
      const parts = [];
      if (displayPrefs.cvatDarkMode) parts.push('CVAT');
      if (displayPrefs.toolDarkMode) parts.push('bảng QC 3D');
      statusEl.textContent = `Đã bật nền tối cho ${parts.join(' & ')}.`;
    } else if (res?.ok && res.scenes > 0) {
      statusEl.textContent = `Đã áp dụng trên ${res.scenes} khung nhìn 3D (${res.cuboidDots} nhóm chấm cuboid, ${res.lidarClouds} đám mây LiDAR).`;
    } else {
      statusEl.textContent = 'Đã lưu cài đặt — sẽ tự áp dụng khi mở job CVAT 3D.';
    }
  }

  function updateDisplayPref(patch) {
    displayPrefs = { ...displayPrefs, ...patch };
    void applyDisplayPrefs({ save: true });
  }

  $$('.qc-theme-option').forEach((btn) => {
    btn.onclick = () => {
      const theme = btn.dataset.theme === 'retro8bit' ? 'retro8bit' : 'minimal';
      updateDisplayPref({ uiTheme: theme });
      setStatus(`Đã chuyển sang giao diện ${theme === 'retro8bit' ? '8-Bit Retro 3D' : 'Tối giản Hiện đại'}.`, 'ok');
    };
  });
  $('#disp-cvat-dark-on').onchange = (e) => updateDisplayPref({ cvatDarkMode: e.target.checked });
  $('#disp-tool-dark-on').onchange = (e) => updateDisplayPref({ toolDarkMode: e.target.checked });
  $('#disp-cuboid-on').onchange = (e) => updateDisplayPref({ cuboidDotEnabled: e.target.checked });
  $('#disp-cuboid-color').oninput = (e) => updateDisplayPref({ cuboidDotColor: e.target.value, cuboidDotEnabled: true });
  $('#disp-cuboid-size').oninput = (e) => updateDisplayPref({ cuboidDotSize: Number(e.target.value), cuboidDotEnabled: true });
  $('#disp-lidar-on').onchange = (e) => updateDisplayPref({ lidarDotEnabled: e.target.checked });
  $('#disp-lidar-color').oninput = (e) => updateDisplayPref({ lidarDotColor: e.target.value, lidarDotEnabled: true });
  $('#disp-lidar-size').oninput = (e) => updateDisplayPref({ lidarDotSize: Number(e.target.value), lidarDotEnabled: true });
  $('#disp-dist-hud-on').onchange = (e) => updateDisplayPref({ showDistanceHud: e.target.checked });
  $('#disp-dist-3d-on').onchange = (e) => updateDisplayPref({ showDistance3d: e.target.checked });
  $('#disp-cam2d-on').onchange = (e) => updateDisplayPref({ showCamera2d: e.target.checked });

  function syncCalibButtons() {
    const quickBtn = $('#qc-calib-quick-btn');
    if (quickBtn) {
      quickBtn.textContent = state.calib ? `Calib ✓ (${state.calibSummary})` : 'Nạp Calib';
      quickBtn.title = state.calib ? 'Đổi file Camera Calibration JSON' : 'Nạp file *_calib.json cho chiếu 2D và xác minh Cam 2D';
    }
  }
  $('#qc-calib-quick-btn').onclick = () => $('#disp-calib-file').click();
  $('#disp-calib-import').onclick = () => $('#disp-calib-file').click();
  $('#disp-calib-file').onchange = async (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || (!parsed.cameras && !parsed.frames)) {
        throw new Error('File calibration JSON cần có mục "cameras" hoặc "frames".');
      }
      state.calib = parsed;
      const frameCount = parsed.frames ? Object.keys(parsed.frames).length : 0;
      const camCount = parsed.cameras ? Object.keys(parsed.cameras).length : 6;
      const summary = frameCount > 0 ? `${frameCount}f×${camCount}c` : `${camCount} cam`;
      state.calibSummary = summary;
      const fullSummary = frameCount > 0 ? `${frameCount} frame × ${camCount} camera` : `${camCount} camera`;
      await bridge('SET_CALIBRATION', parsed);
      $('#disp-calib-clear').disabled = false;
      $('#disp-calib-status').textContent = `Đã nạp (${fullSummary})`;
      syncCalibButtons();
      updateDisplayPref({ showCamera2d: true });
      setStatus(`Đã nạp calibration (${fullSummary}).`, 'ok');
    } catch (err) {
      setStatus(`Lỗi nhập calibration: ${err.message}`, 'err');
    }
  };
  $('#disp-calib-clear').onclick = async () => {
    state.calib = null;
    state.calibSummary = '';
    await bridge('SET_CALIBRATION', null);
    $('#disp-calib-clear').disabled = true;
    $('#disp-calib-status').textContent = 'Chưa có calibration';
    syncCalibButtons();
    updateDisplayPref({ showCamera2d: false });
    setStatus('Đã gỡ camera calibration.', 'ok');
  };

  $$('.qc-swatches .qc-swatch').forEach((btn) => {
    btn.onclick = () => {
      const target = btn.parentElement.dataset.target;
      const color = btn.dataset.color;
      if (target === 'cuboid') updateDisplayPref({ cuboidDotColor: color, cuboidDotEnabled: true });
      else if (target === 'lidar') updateDisplayPref({ lidarDotColor: color, lidarDotEnabled: true });
    };
  });
  $('#disp-reapply').onclick = () => void applyDisplayPrefs({ save: false });
  $('#disp-reset').onclick = () => {
    displayPrefs = { ...DEFAULT_DISPLAY_PREFS };
    void applyDisplayPrefs({ save: true });
    setStatus('Đã khôi phục hiển thị CVAT về mặc định.', 'ok');
  };

  window.addEventListener('storage', (event) => {
    if (event.storageArea === localStorage && (event.key === DISPLAY_PREFS_KEY || event.key === null)) {
      displayPrefs = loadDisplayPrefs();
      void applyDisplayPrefs({ save: false });
    }
  });

  // ---------------- khởi tạo
  async function loadProfiles() {
    loadCustoms();
    for (const name of BUILTIN_FILES) {
      try {
        const res = await fetch(chrome.runtime.getURL(`rules/${name}.json`));
        if (res.ok) state.builtins[name] = await res.json();
      } catch (_) {}
    }
    const savedActive = localStorage.getItem(ACTIVE_KEY);
    if (savedActive && allProfiles()[savedActive]) state.activeName = savedActive;
    else state.activeName = state.builtins[DEFAULT_PROFILE] ? DEFAULT_PROFILE : Object.keys(allProfiles())[0];
    refreshProfileSelectors();
    renderAssumptions();
  }

  const profilesReady = loadProfiles();
  displayPrefs = loadDisplayPrefs();
  void applyDisplayPrefs({ save: false });
  const initialCheck = syncPanelCheck();
  self.QCPanel = { selectListJob };

  const requestedUrl = new URL(location.href);
  if (initialCheck && !initialCheck.jobUrl && requestedUrl.searchParams.get('lidar_qc') === '1') {
    requestedUrl.searchParams.delete('lidar_qc');
    history.replaceState(history.state, '', requestedUrl.href);
    panel.classList.add('open');
    void profilesReady.then(() => setTimeout(() => {
      if (isDisplayed(initialCheck)) void runCheck(initialCheck);
    }, 600));
  }
})();
