// Trình đọc tài liệu Guideline (.docx/.md/.txt/.pdf), tạo Prompt chuẩn và chuẩn hóa JSON Profile.
// Chạy được trong cả Chrome Extension và Node.js (cho unit test).
(function (root) {
  const inNode = typeof module !== 'undefined' && module.exports;
  const QC = inNode ? require('./qc_core.js') : root.QC;

  const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
  const normId = (s) => String(s || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

  // Giải mã XML entity cơ bản trong word/document.xml
  function decodeXmlEntities(str) {
    return String(str || '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
      .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  }

  // Trích text + bảng Markdown từ word/document.xml (giữ cấu trúc bảng kích thước LxWxH)
  function extractDocxXmlToMarkdown(xmlText) {
    const out = [];
    const stripRuns = (chunk) => {
      const parts = [];
      const re = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>/g;
      let m;
      while ((m = re.exec(chunk)) !== null) {
        if (m[1] !== undefined) parts.push(decodeXmlEntities(m[1]));
        else parts.push(' ');
      }
      return parts.join('').replace(/\s+/g, ' ').trim();
    };

    // Tách theo thứ tự xuất hiện của bảng (<w:tbl>) và đoạn văn (<w:p>) ngoài bảng
    const bodyMatch = xmlText.match(/<w:body\b[^>]*>([\s\S]*?)<\/w:body>/);
    const body = bodyMatch ? bodyMatch[1] : xmlText;
    const blockRe = /<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>|<w:p\b[^>]*>[\s\S]*?<\/w:p>/g;
    let bm;
    while ((bm = blockRe.exec(body)) !== null) {
      const block = bm[0];
      if (block.startsWith('<w:tbl')) {
        const rows = [];
        const trRe = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g;
        let tr;
        while ((tr = trRe.exec(block)) !== null) {
          const cells = [];
          const tcRe = /<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g;
          let tc;
          while ((tc = tcRe.exec(tr[1])) !== null) {
            cells.push(stripRuns(tc[1]).replace(/\|/g, '/'));
          }
          if (cells.some(Boolean)) rows.push(cells);
        }
        if (rows.length) {
          const cols = Math.max(...rows.map((r) => r.length));
          const padRow = (r) => Array.from({ length: cols }, (_, i) => r[i] || '').join(' | ');
          out.push('');
          out.push(`| ${padRow(rows[0])} |`);
          out.push(`| ${Array.from({ length: cols }, () => '---').join(' | ')} |`);
          for (let i = 1; i < rows.length; i++) out.push(`| ${padRow(rows[i])} |`);
          out.push('');
        }
      } else {
        const text = stripRuns(block);
        if (!text) continue;
        const isHeading = /<w:pStyle\b[^>]*w:val="(?:Heading|Title)[^"]*"/i.test(block);
        out.push(isHeading ? `\n## ${text}` : text);
      }
    }
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  async function readGuidelineFile(file, readZipFn = QC?.readZip) {
    const name = file.name || 'guideline';
    const ext = name.split('.').pop().toLowerCase();
    if (ext === 'pdf') {
      const buf = await file.arrayBuffer();
      const u8 = new Uint8Array(buf);
      let bin = '';
      for (let i = 0; i < u8.length; i += 0x8000) {
        bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
      }
      return {
        name,
        ext,
        isPdf: true,
        text: '',
        pdfBase64: btoa(bin),
        pdfMime: 'application/pdf',
        sizeBytes: u8.length,
      };
    }
    if (ext === 'docx') {
      const buf = await file.arrayBuffer();
      const entries = await readZipFn(buf);
      const docEntry = entries.find((e) => e.name.toLowerCase() === 'word/document.xml');
      if (!docEntry) throw new Error('File .docx không chứa word/document.xml hợp lệ');
      const xml = new TextDecoder('utf-8').decode(docEntry.data);
      const md = extractDocxXmlToMarkdown(xml);
      if (!md) throw new Error('Không trích xuất được nội dung văn bản từ file .docx');
      return { name, ext, isPdf: false, text: md, pdfBase64: null, sizeBytes: buf.byteLength };
    }
    const text = await file.text();
    if (!text.trim()) throw new Error('Tài liệu rỗng');
    return { name, ext, isPdf: false, text: text.trim(), pdfBase64: null, sizeBytes: text.length };
  }

  // JSON Schema cứng gửi cho Gemini Structured Output (tránh object key động để model tuân thủ 100%)
  const GEMINI_RESPONSE_SCHEMA = {
    type: 'OBJECT',
    required: ['profile', 'description', 'groups', 'classes', 'extractions', 'assumptions'],
    properties: {
      profile: { type: 'STRING', description: 'Tên profile ngắn gọn dạng snake_case (vd: guideline_3d_v2)' },
      description: { type: 'STRING', description: 'Mô tả ngắn bằng tiếng Việt về bộ luật này' },
      source: { type: 'STRING', description: 'Tên tài liệu guideline gốc' },
      dt_seconds: { type: 'NUMBER', description: 'Bước thời gian giữa 2 frame liên tiếp (giây), mặc định 0.5' },
      groups: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          required: ['id', 'label', 'max_range_m', 'size_tolerance'],
          properties: {
            id: { type: 'STRING' },
            label: { type: 'STRING' },
            max_range_m: { type: 'NUMBER' },
            size_tolerance: { type: 'NUMBER', description: 'Sai số tỉ lệ, vd 0.05 cho ±5%, 0.10 cho ±10%' },
          },
        },
      },
      classes: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          required: ['id', 'group', 'is_vehicle', 'length_min', 'length_max', 'width_min', 'width_max', 'height_min', 'height_max'],
          properties: {
            id: { type: 'STRING' },
            aliases: { type: 'ARRAY', items: { type: 'STRING' } },
            group: { type: 'STRING' },
            is_vehicle: { type: 'BOOLEAN' },
            axis_free: { type: 'BOOLEAN' },
            length_min: { type: 'NUMBER' },
            length_max: { type: 'NUMBER' },
            width_min: { type: 'NUMBER' },
            width_max: { type: 'NUMBER' },
            height_min: { type: 'NUMBER' },
            height_max: { type: 'NUMBER' },
            min_points: { type: 'INTEGER' },
            max_speed_mps: { type: 'NUMBER' },
          },
        },
      },
      overlap_max_iou: { type: 'NUMBER' },
      overlap_allowed_pairs: {
        type: 'ARRAY',
        items: { type: 'ARRAY', items: { type: 'STRING' } },
      },
      heading_front_axis: { type: 'STRING', enum: ['+x', '-x', '+y', '-y'] },
      heading_min_speed_mps: { type: 'NUMBER' },
      heading_max_yaw_rate_deg_s: { type: 'NUMBER' },
      attributes_max_occluded_frames: { type: 'INTEGER' },
      forbid_occluded_and_outside: { type: 'BOOLEAN' },
      forbid_track_reuse: { type: 'BOOLEAN' },
      extractions: {
        type: 'ARRAY',
        description: 'Bảng đối chiếu minh bạch từng quy tắc đã trích xuất',
        items: {
          type: 'OBJECT',
          required: ['field', 'value', 'status', 'quote'],
          properties: {
            field: { type: 'STRING', description: 'Tên thông số (vd: classes.car.size, groups.vehicle.max_range_m)' },
            value: { type: 'STRING', description: 'Giá trị rút ra' },
            status: { type: 'STRING', enum: ['from_doc', 'inferred', 'default'] },
            quote: { type: 'STRING', description: 'Trích dẫn ngắn câu/hàng bảng gốc trong tài liệu (hoặc ghi Không nêu trong tài liệu)' },
          },
        },
      },
      assumptions: {
        type: 'ARRAY',
        items: { type: 'STRING' },
        description: 'Ghi chú tiếng Việt cho những tham số không có con số rõ trong tài liệu',
      },
    },
  };

  function buildSystemPrompt() {
    return [
      'Bạn là kỹ sư QA dữ liệu LiDAR 3D (CVAT 3D Cuboid). Hãy đọc tài liệu Guideline gán nhãn 3D và trích xuất chính xác thành cấu trúc JSON Profile QC Cuboid 3D.',
      'QUY TẮC CHỐNG ẢO GIÁC BẮT BUỘC:',
      '1. Với mọi class và bảng kích thước L (length) × W (width) × H (height) (đơn vị mét), phạm vi khoảng cách (max_range_m), sai số kích thước (size_tolerance, vd ±5% = 0.05), số frame occluded tối đa: TRÍCH XUẤT CHÍNH XÁC theo tài liệu và ghi trích dẫn ngắn vào `extractions` với `status: "from_doc"`.',
      '2. Đảm bảo `length_min <= length_max`, `width_min <= width_max`, `height_min <= height_max` (nếu bảng có nhiều loại con trong cùng 1 class thì lấy khoảng hợp [min, max]).',
      '3. Với các thông số kỹ thuật mà tài liệu KHÔNG nêu số cụ thể (thường là `min_points`, `max_speed_mps`, `overlap_max_iou`, `heading_max_yaw_rate_deg_s`): dùng giá trị mặc định hợp lý, đánh dấu `status: "default"` trong `extractions`, và giải thích ngắn gọn vào mảng `assumptions` bằng tiếng Việt.',
      '4. Nếu class là vật thể không phân biệt trục dài/ngắn (vd barrier, traffic_cone), đặt `axis_free: true` và `is_vehicle: false`.',
      '5. Mọi `classes[*].group` phải trùng khớp với một `id` trong mảng `groups`.',
      '6. Trả về DUY NHẤT JSON hợp lệ, không thêm lời giải thích ngoài JSON.',
    ].join('\n');
  }

  function buildCopyPrompt(doc) {
    const schemaHint = JSON.stringify({
      profile: 'ten_profile_snake_case',
      description: 'Mô tả ngắn bằng tiếng Việt',
      source: doc?.name || 'Guideline',
      dt_seconds: 0.5,
      groups: [
        { id: 'vehicle', label: 'Vehicle', max_range_m: 50, size_tolerance: 0.05 },
        { id: 'vru', label: 'VRU', max_range_m: 40, size_tolerance: 0.1 },
        { id: 'static', label: 'Static', max_range_m: 30, size_tolerance: 0.1 },
      ],
      classes: [
        {
          id: 'car', aliases: ['car', 'sedan', 'suv'], group: 'vehicle', is_vehicle: true, axis_free: false,
          length_min: 3.5, length_max: 5.5, width_min: 1.6, width_max: 2.2, height_min: 1.3, height_max: 2.0,
          min_points: 10, max_speed_mps: 35,
        },
      ],
      overlap_max_iou: 0.05,
      overlap_allowed_pairs: [],
      heading_front_axis: '+x',
      heading_min_speed_mps: 1.0,
      heading_max_yaw_rate_deg_s: 120,
      attributes_max_occluded_frames: 6,
      forbid_occluded_and_outside: true,
      forbid_track_reuse: true,
      extractions: [
        { field: 'classes.car.size', value: 'L[3.5,5.5] W[1.6,2.2] H[1.3,2.0]', status: 'from_doc', quote: 'Trích dẫn hàng bảng gốc...' },
      ],
      assumptions: ['min_points không có trong tài liệu, dùng giá trị mặc định ước lượng.'],
    }, null, 2);

    const header = [
      buildSystemPrompt(),
      '',
      'ĐỊNH DẠNG JSON BẮT BUỘC (chỉ trả về 1 khối JSON duy nhất):',
      '```json',
      schemaHint,
      '```',
    ].join('\n');

    if (!doc) {
      return `${header}\n\n[Hãy đính kèm file Guideline (.pdf / .docx) hoặc dán nội dung Guideline vào ngay bên dưới tin nhắn này]`;
    }
    if (doc.isPdf) {
      return `${header}\n\n[ĐÃ CHỌN FILE PDF: "${doc.name}" — Hãy đính kèm trực tiếp file PDF này vào cửa sổ ChatGPT / Gemini / Claude Web cùng với prompt này, sau đó copy khối JSON kết quả dán ngược lại vào Extension.]`;
    }
    const maxChars = 48000;
    const body = doc.text.length > maxChars ? `${doc.text.slice(0, maxChars)}\n\n[...đã cắt bớt vì quá dài...]` : doc.text;
    return `${header}\n\n--- NỘI DUNG GUIDELINE (${doc.name}) ---\n${body}`;
  }

  function extractJsonString(rawText) {
    const s = String(rawText || '').trim();
    if (!s) throw new Error('Nội dung JSON đang trống');
    const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fenced ? fenced[1].trim() : s;
    try {
      return JSON.parse(candidate);
    } catch (_) {
      const start = candidate.indexOf('{');
      const end = candidate.lastIndexOf('}');
      if (start >= 0 && end > start) {
        return JSON.parse(candidate.slice(start, end + 1));
      }
      throw new Error('Không phân tích được JSON hợp lệ từ phản hồi AI');
    }
  }

  function clampPair(lo, hi, fallbackLo, fallbackHi) {
    let a = Number(lo), b = Number(hi);
    if (!Number.isFinite(a) || a <= 0) a = fallbackLo;
    if (!Number.isFinite(b) || b <= 0) b = fallbackHi;
    if (a > b) [a, b] = [b, a];
    return [Math.round(a * 100) / 100, Math.round(b * 100) / 100];
  }

  function normalizeAiOutput(rawOrText, docName = '') {
    const raw = typeof rawOrText === 'string' ? extractJsonString(rawOrText) : rawOrText;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('Dữ liệu AI trả về phải là một object JSON');
    }

    const extractions = Array.isArray(raw.extractions) ? raw.extractions.map((x) => ({
      field: String(x.field || ''),
      value: String(x.value || ''),
      status: ['from_doc', 'inferred', 'default'].includes(x.status) ? x.status : 'inferred',
      quote: String(x.quote || ''),
    })) : [];

    // Nếu người dùng dán trực tiếp một file profile chuẩn rules/*.json đã đủ cấu trúc
    if (raw.classes && !Array.isArray(raw.classes) && typeof raw.classes === 'object' && raw.size && raw.points && raw.overlap && raw.heading) {
      const prof = JSON.parse(JSON.stringify(raw));
      delete prof.extractions;
      prof.profile = normId(prof.profile) || normId(docName.replace(/\.[^.]+$/, '')) || 'ai_guideline_profile';
      if (!prof.camera_2d_verify) {
        prof.camera_2d_verify = { enabled: false, min_conf: 0.15, min_iou_2d: 0.25, min_box_px: 14 };
      }
      const errors = QC ? QC.validateProfile(prof) : [];
      return { profile: prof, extractions, errors };
    }

    // Chuyển đổi từ schema mảng chuẩn hóa của AI -> schema rules/*.json
    const groups = {};
    if (Array.isArray(raw.groups) && raw.groups.length) {
      for (const g of raw.groups) {
        const gid = normId(g.id || g.label);
        if (!gid) continue;
        let tol = Number(g.size_tolerance);
        if (!Number.isFinite(tol) || tol < 0) tol = 0.05;
        if (tol > 1) tol = tol / 100; // phòng trường hợp AI ghi 5 thay vì 0.05
        groups[gid] = {
          label: String(g.label || gid),
          max_range_m: Number.isFinite(Number(g.max_range_m)) && Number(g.max_range_m) > 0 ? Number(g.max_range_m) : 50,
          size_tolerance: Math.round(tol * 1000) / 1000,
        };
      }
    } else if (raw.groups && typeof raw.groups === 'object') {
      Object.assign(groups, raw.groups);
    }
    if (!Object.keys(groups).length) {
      groups.vehicle = { label: 'Vehicle', max_range_m: 50, size_tolerance: 0.05 };
      groups.vru = { label: 'Vulnerable road user', max_range_m: 40, size_tolerance: 0.1 };
      groups.static = { label: 'Static object', max_range_m: 30, size_tolerance: 0.1 };
    }
    const defaultGroup = Object.keys(groups)[0];

    const classes = {};
    const rawClasses = Array.isArray(raw.classes)
      ? raw.classes
      : raw.classes && typeof raw.classes === 'object'
        ? Object.entries(raw.classes).map(([id, c]) => ({ id, ...c }))
        : [];
    for (const c of rawClasses) {
      const cid = normId(c.id || c.name);
      if (!cid) continue;
      let grp = normId(c.group);
      if (!grp || !groups[grp]) grp = defaultGroup;
      const aliases = Array.isArray(c.aliases) && c.aliases.length
        ? [...new Set([cid, ...c.aliases.map((a) => String(a).trim()).filter(Boolean)])]
        : [cid];
      const len = c.size?.length
        ? clampPair(c.size.length[0], c.size.length[1], 1.0, 5.0)
        : clampPair(c.length_min, c.length_max, 1.0, 5.0);
      const wid = c.size?.width
        ? clampPair(c.size.width[0], c.size.width[1], 0.6, 2.5)
        : clampPair(c.width_min, c.width_max, 0.6, 2.5);
      const hei = c.size?.height
        ? clampPair(c.size.height[0], c.size.height[1], 0.8, 2.5)
        : clampPair(c.height_min, c.height_max, 0.8, 2.5);
      classes[cid] = {
        aliases,
        group: grp,
        is_vehicle: Boolean(c.is_vehicle),
        axis_free: Boolean(c.axis_free),
        size: { length: len, width: wid, height: hei },
        min_points: Number.isFinite(Number(c.min_points)) && Number(c.min_points) >= 1 ? Math.round(Number(c.min_points)) : 5,
        max_speed_mps: Number.isFinite(Number(c.max_speed_mps)) && Number(c.max_speed_mps) > 0 ? Number(c.max_speed_mps) : (c.is_vehicle ? 35 : 8),
      };
    }

    const frontAxis = ['+x', '-x', '+y', '-y'].includes(raw.heading_front_axis) ? raw.heading_front_axis : '+x';
    const dt = Number(raw.dt_seconds);
    const assumptions = Array.isArray(raw.assumptions) ? raw.assumptions.map(String).filter(Boolean) : [];
    if (!assumptions.some((a) => /camera_2d_verify|2D/i.test(a))) {
      assumptions.push('camera_2d_verify mặc định tắt (enabled: false); có thể bật khi đã nạp file calibration camera.');
    }

    const verifiable = Object.entries(classes)
      .filter(([cid, c]) => c.is_vehicle || /pedestrian|person|bicycle|motorcycle|two_wheels|cyclist/i.test(cid))
      .map(([cid]) => cid);

    const profile = {
      profile: normId(raw.profile) || normId(docName.replace(/\.[^.]+$/, '')) || 'ai_guideline_profile',
      description: String(raw.description || `Profile sinh tự động từ ${docName || 'tài liệu Guideline'}`),
      source: String(raw.source || docName || 'Guideline AI Extractor'),
      dt_seconds: Number.isFinite(dt) && dt > 0 ? dt : 0.5,
      report_interpolated: false,
      groups,
      classes,
      taxonomy: { enabled: true },
      range: { enabled: true },
      points: { enabled: true, ref_distance: 20, min_floor: 1, skip_occluded: true },
      floating: { enabled: true, max_gap_m: 0.35 },
      sunken: { enabled: false, min_depth_m: 0.2, min_corners: 3 },
      size: { enabled: true, min_dim: 0.05, high_if_off_by: 0.5 },
      size_consistency: { enabled: true, max_deviation: 0.05 },
      overlap: {
        enabled: true,
        max_iou: Number.isFinite(Number(raw.overlap_max_iou)) && Number(raw.overlap_max_iou) >= 0 ? Number(raw.overlap_max_iou) : 0.05,
        high_iou: 0.5,
        allowed_pairs: Array.isArray(raw.overlap_allowed_pairs)
          ? raw.overlap_allowed_pairs.filter((p) => Array.isArray(p) && p.length === 2).map(([a, b]) => [normId(a), normId(b)])
          : [],
      },
      heading: {
        enabled: true,
        front_axis: frontAxis,
        reference_frame: 'lidar',
        min_speed_mps: Number.isFinite(Number(raw.heading_min_speed_mps)) && Number(raw.heading_min_speed_mps) > 0 ? Number(raw.heading_min_speed_mps) : 1.0,
        reverse_angle_deg: 135,
        flip_angle_deg: 150,
        max_yaw_rate_deg_s: Number.isFinite(Number(raw.heading_max_yaw_rate_deg_s)) && Number(raw.heading_max_yaw_rate_deg_s) >= 0 ? Number(raw.heading_max_yaw_rate_deg_s) : 120,
        ego_motion: 'median',
        vehicle_only: true,
      },
      trajectory: { enabled: true },
      attributes: {
        enabled: true,
        max_occluded_frames: Number.isFinite(Number(raw.attributes_max_occluded_frames)) && Number(raw.attributes_max_occluded_frames) >= 1
          ? Math.round(Number(raw.attributes_max_occluded_frames)) : 6,
        forbid_occluded_and_outside: raw.forbid_occluded_and_outside !== false,
        forbid_track_reuse: raw.forbid_track_reuse !== false,
      },
      camera_2d_verify: {
        enabled: false,
        min_conf: 0.15,
        min_iou_2d: 0.25,
        min_box_px: 14,
        verify_classes: verifiable,
      },
      assumptions,
    };

    const errors = QC ? QC.validateProfile(profile) : [];
    return { profile, extractions, errors };
  }

  function callGeminiBackground({ apiKey, model = DEFAULT_GEMINI_MODEL, doc }) {
    return new Promise((resolve, reject) => {
      if (!chrome?.runtime?.sendMessage) {
        reject(new Error('Không tìm thấy Chrome extension runtime'));
        return;
      }
      const prompt = doc.isPdf
        ? `${buildSystemPrompt()}\n\nHãy đọc toàn bộ file PDF đính kèm ("${doc.name}") và xuất JSON theo đúng schema.`
        : `${buildSystemPrompt()}\n\n--- NỘI DUNG GUIDELINE (${doc.name}) ---\n${doc.text.slice(0, 60000)}`;
      chrome.runtime.sendMessage({
        type: 'QC_GEMINI_GENERATE',
        apiKey,
        model,
        prompt,
        pdfBase64: doc.isPdf ? doc.pdfBase64 : null,
        pdfMime: doc.isPdf ? doc.pdfMime : null,
        responseSchema: GEMINI_RESPONSE_SCHEMA,
      }, (resp) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (!resp?.ok) {
          reject(new Error(resp?.error || 'Gemini API không phản hồi hợp lệ'));
          return;
        }
        resolve({ text: resp.text, usedModel: resp.usedModel || model });
      });
    });
  }

  const api = {
    DEFAULT_GEMINI_MODEL,
    GEMINI_RESPONSE_SCHEMA,
    extractDocxXmlToMarkdown,
    readGuidelineFile,
    buildCopyPrompt,
    extractJsonString,
    normalizeAiOutput,
    callGeminiBackground,
  };

  if (inNode) module.exports = api;
  else root.QCGuidelineAI = api;
})(typeof self !== 'undefined' ? self : this);
