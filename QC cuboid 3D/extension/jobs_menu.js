// Thêm QC job ngay dưới View analytics trong menu của CVAT /jobs.
(function () {
  const selectListJob = self.QCPanel?.selectListJob;
  if (!selectListJob) return;

  const analyticsSelector = 'a[href*="/jobs/"]';
  let scanQueued = false;
  let stopScanTimer = null;

  function normalizedText(element) {
    return (element?.innerText || element?.textContent || '').trim().replace(/\s+/g, ' ');
  }

  function isVisible(element) {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden';
  }

  function jobFromAnalyticsLink(link) {
    let url;
    try {
      url = new URL(link.href, location.href);
    } catch (_) {
      return null;
    }
    if (url.origin !== location.origin) return null;
    const match = url.pathname.match(/^\/tasks\/[1-9]\d*\/jobs\/([1-9]\d*)\/analytics\/?$/);
    if (!match) return null;
    const jobId = Number(match[1]);
    if (!Number.isSafeInteger(jobId)) return null;
    url.pathname = url.pathname.replace(/\/analytics\/?$/, '');
    const listOrg = new URLSearchParams(location.search).get('org');
    if (listOrg && !url.searchParams.has('org')) url.searchParams.set('org', listOrg);
    return { jobId, url };
  }

  function menuEntryFrom(link) {
    for (let element = link; element && element !== document.body; element = element.parentElement) {
      const className = typeof element.className === 'string' ? element.className : '';
      if (element.getAttribute('role') === 'menuitem' || /menu[-_ ]?item|dropdown[-_ ]?item/i.test(className)) return element;
      if (element.tagName === 'LI') return element;
    }
    for (let element = link; element && element !== document.body; element = element.parentElement) {
      if (element.tagName === 'BUTTON' || element.tagName === 'A') return element;
    }
    return link.parentElement || link;
  }

  function addAction(link, job) {
    const entry = menuEntryFrom(link);
    const siblingHost = entry.parentElement;
    if (!siblingHost) return false;

    const existing = siblingHost.querySelector(':scope > [data-syntax-qc-job]');
    if (existing?.dataset.jobId === String(job.jobId)) return true;
    existing?.remove();

    const item = entry.cloneNode(false);
    item.removeAttribute('id');
    item.dataset.syntaxQcJob = 'true';
    item.dataset.jobId = job.jobId;
    item.setAttribute('role', 'menuitem');
    item.setAttribute('tabindex', '0');
    if (item instanceof HTMLButtonElement) item.type = 'button';

    const label = document.createElement('span');
    const originalLabel = entry.querySelector('span');
    if (originalLabel?.className) label.className = originalLabel.className;
    label.textContent = 'QC job';
    item.replaceChildren(label);

    const launch = (event) => {
      event.preventDefault();
      event.stopPropagation();
      selectListJob(job);
    };
    item.addEventListener('click', launch);
    item.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') launch(event);
    });
    entry.insertAdjacentElement('afterend', item);
    return true;
  }

  function scan() {
    if (!/^\/jobs\/?$/.test(location.pathname)) return;
    for (const link of document.querySelectorAll(analyticsSelector)) {
      if (normalizedText(link) !== 'View analytics' || !isVisible(link)) continue;
      const job = jobFromAnalyticsLink(link);
      if (job) addAction(link, job);
    }
  }

  function scheduleScan() {
    if (scanQueued) return;
    scanQueued = true;
    queueMicrotask(() => {
      scanQueued = false;
      scan();
    });
  }

  const observer = new MutationObserver(scheduleScan);
  document.addEventListener('click', (event) => {
    if (!/^\/jobs\/?$/.test(location.pathname)) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('[data-syntax-qc-job]')) return;
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'aria-hidden'],
    });
    clearTimeout(stopScanTimer);
    stopScanTimer = setTimeout(() => observer.disconnect(), 5000);
    scheduleScan();
  }, true);

  scheduleScan();
})();
