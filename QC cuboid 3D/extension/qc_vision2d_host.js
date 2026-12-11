// Host cùng origin extension để chạy Web Worker ONNX 2D (tách khỏi CSP trang CVAT).
function connectVision2dWorker({ source, data, ports }) {
  if (source !== window.parent || data?.type !== 'QC_VISION2D_CONNECT' || ports.length !== 1) return;
  window.removeEventListener('message', connectVision2dWorker);
  const [port] = ports;
  try {
    const worker = new Worker('qc_vision2d_worker.js', { name: 'QC Vision 2D ONNX' });
    worker.postMessage({ port }, [port]);
  } catch (error) {
    port.postMessage({ error: error?.message || String(error) });
  }
}

window.addEventListener('message', connectVision2dWorker);
