// Mỗi lượt QC nối các Web Worker qua MessagePort để chuyển dữ liệu LiDAR dạng nhị phân.
(function (root) {
  const WORKER_COUNT = 4;
  const START_TIMEOUT_MS = 4000;
  const FRAME_TIMEOUT_MS = 60000;
  let nextJob = Promise.resolve();

  function createLane() {
    const { port1, port2 } = new MessageChannel();
    let pending;
    port1.onmessage = ({ data }) => pending?.(data?.error ? new Error(data.error) : null, data);
    port1.onmessageerror = () => pending?.(new Error('Không đọc được kết quả từ worker LiDAR'));

    function wait(timeoutMs, send) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => pending?.(new Error('Worker LiDAR phản hồi quá lâu')), timeoutMs);
        pending = (error, value) => {
          clearTimeout(timer);
          pending = null;
          if (error) reject(error);
          else resolve(value);
        };
        try {
          send?.();
        } catch (error) {
          pending(error);
        }
      });
    }

    return {
      port: port2,
      async ready() {
        const response = await wait(START_TIMEOUT_MS);
        if (response.ready !== true) throw new Error('Worker LiDAR chưa sẵn sàng');
      },
      async check(task) {
        // Giữ mảng gốc để có thể kiểm tra lại nếu worker dừng giữa frame.
        const points = task.points.slice();
        const response = await wait(FRAME_TIMEOUT_MS, () => {
          port1.postMessage({ ...task, points }, [points.buffer]);
        });
        return response.result;
      },
      close() {
        pending?.(new Error('Đã đóng worker LiDAR'));
        port1.close();
      },
    };
  }

  async function openPool(profile) {
    // Tài liệu của extension tạo worker cùng origin. Giữ khung trong viewport để Chromium cấp lịch chạy như tab hiện tại.
    const host = document.createElement('iframe');
    host.setAttribute('aria-hidden', 'true');
    host.tabIndex = -1;
    host.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;border:0;pointer-events:none';
    host.src = chrome.runtime.getURL('qc_lidar_host.html');
    const lanes = Array.from({ length: WORKER_COUNT }, createLane);
    const close = () => {
      lanes.forEach((lane) => lane.close());
      host.remove();
    };

    let loadTimer;
    try {
      await new Promise((resolve, reject) => {
        loadTimer = setTimeout(() => reject(new Error('Không tải được trang tính LiDAR')), START_TIMEOUT_MS);
        host.onload = resolve;
        host.onerror = () => reject(new Error('Không tải được trang tính LiDAR'));
        document.body.append(host);
      });
      clearTimeout(loadTimer);

      const origin = new URL(host.src).origin;
      host.contentWindow.postMessage({ type: 'QC_LIDAR_CONNECT', profile }, origin, lanes.map((lane) => lane.port));
      await Promise.all(lanes.map((lane) => lane.ready()));
      return { checks: lanes.map((lane) => lane.check), close };
    } catch (error) {
      close();
      throw error;
    } finally {
      clearTimeout(loadTimer);
    }
  }

  async function createPool(profile) {
    // Các job trong cùng tab lần lượt dùng chung giới hạn worker.
    const previous = nextJob;
    let release;
    nextJob = new Promise((resolve) => { release = resolve; });
    await previous;
    try {
      const pool = await openPool(profile);
      return {
        checks: pool.checks,
        close() {
          pool.close();
          release();
        },
      };
    } catch (error) {
      release();
      throw error;
    }
  }

  root.QCLidarWorkers = { createPool };
})(self);
