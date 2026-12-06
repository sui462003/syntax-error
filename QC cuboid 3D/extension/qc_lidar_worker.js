importScripts('qc_core.js');

self.addEventListener('message', ({ data: { profile, port } }) => {
  try {
    const rules = self.QC.makeRules(profile);
    port.onmessage = ({ data: task }) => {
      try {
        port.postMessage({ result: self.QC.checkLidarFrame(task, rules) });
      } catch (error) {
        port.postMessage({ error: error.message });
      }
    };
    port.postMessage({ ready: true });
  } catch (error) {
    port.postMessage({ error: error.message });
  }
}, { once: true });
