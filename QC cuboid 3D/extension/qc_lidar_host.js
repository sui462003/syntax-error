// Dữ liệu frame đi thẳng qua các MessagePort được chuyển sang worker.
function connectLidarWorkers({ source, data, ports }) {
  if (source !== window.parent || data?.type !== 'QC_LIDAR_CONNECT' || ports.length !== 4) return;
  window.removeEventListener('message', connectLidarWorkers);
  ports.forEach((port, index) => {
    try {
      const worker = new Worker('qc_lidar_worker.js', { name: `Syntax LiDAR ${index + 1}` });
      worker.postMessage({ profile: data.profile, port }, [port]);
    } catch (error) {
      port.postMessage({ error: error.message });
    }
  });
}

window.addEventListener('message', connectLidarWorkers);
