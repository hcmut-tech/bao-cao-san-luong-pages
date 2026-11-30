(() => {
  const storageKey = 'report-plan-kit-v1';
  const towers = ['N1', 'N2'];
  const maxBytes = 1_600_000;
  const picker = document.querySelector('#plan-file');
  const status = document.querySelector('#plan-status');
  const section = document.querySelector('#plan-settings');
  let plans = null;
  let currentImport = 0;

  function isPoint(point) {
    return Array.isArray(point) && point.length === 2 && point.every(n => Number.isInteger(n) && n >= 0 && n <= 1200);
  }

  function isBox(box) {
    return Array.isArray(box) && box.length === 4 && box.every(n => Number.isInteger(n) && n >= 0 && n <= 1200)
      && box[2] >= 80 && box[3] >= 80;
  }

  function isPlan(plan) {
    const prefix = 'data:image/png;base64,';
    const image = plan?.image;
    if (typeof image !== 'string' || !image.startsWith(prefix)) return false;
    try {
      if (!atob(image.slice(prefix.length)).startsWith('\x89PNG\r\n\x1a\n')) return false;
    } catch {
      return false;
    }
    const layout = plan.layout;
    if (!isBox(layout?.table) || !isBox(layout?.notes)) return false;
    if (!Array.isArray(layout.markers) || !layout.markers.length || layout.markers.length > 9 || !layout.markers.every(isPoint)) return false;
    return layout.outlines === undefined || (Array.isArray(layout.outlines)
      && layout.outlines.length === layout.markers.length
      && layout.outlines.every(outline => Array.isArray(outline) && outline.length >= 3 && outline.length <= 40 && outline.every(isPoint)));
  }

  function readKit(text) {
    if (!text?.trim()) throw new Error('Tệp trống. Hãy tải tệp về ứng dụng Tệp hoặc thư mục Tải xuống rồi chọn lại.');
    if (text.length > maxBytes) throw new Error('Tệp quá lớn. Hãy chọn đúng tệp mat-bang-n1-n2.json.');
    let kit;
    try {
      kit = JSON.parse(text.trim());
    } catch {
      throw new Error('Tệp không đọc được dưới dạng JSON. Nếu bạn tải bản ZIP, hãy giải nén trước.');
    }
    if (kit?.version !== 1 || !towers.every(tower => isPlan(kit.plans?.[tower]))) {
      throw new Error('Tệp thiếu dữ liệu mặt bằng N1 hoặc N2. Hãy tải lại tệp mặt bằng đã được cấp.');
    }
    return Object.fromEntries(towers.map(tower => [tower, kit.plans[tower]]));
  }

  async function readFile(file) {
    if (typeof file.text === 'function') {
      try {
        return await file.text();
      } catch {
        // Try the older file API for providers and browsers that reject Blob.text().
      }
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reader.onabort = () => reject(new Error('Điện thoại chưa đọc được tệp. Hãy tải tệp về máy và chọn lại từ ứng dụng Tệp.'));
      reader.readAsText(file);
    });
  }

  globalThis.ReportPlanKit = { get: tower => plans?.[tower] };
  try {
    plans = readKit(localStorage.getItem(storageKey));
  } catch {
    plans = null;
  }
  status.textContent = plans
    ? 'Đã lưu mặt bằng N1/N2 trên trình duyệt này.'
    : 'Nạp tệp một lần để dùng mặt bằng khi xuất ảnh. Tệp chỉ lưu trên thiết bị này.';
  section.open = !plans;

  picker.onchange = async () => {
    const file = picker.files?.[0];
    if (!file) return;
    const request = ++currentImport;
    status.textContent = 'Đang đọc tệp mặt bằng…';
    try {
      if (file.size > maxBytes) throw new Error('Tệp quá lớn. Hãy chọn đúng tệp mat-bang-n1-n2.json.');
      if (/\.zip$/i.test(file.name)) throw new Error('Hãy giải nén tệp ZIP trước, sau đó chọn tệp mat-bang-n1-n2.json ở bên trong.');
      const imported = readKit(await readFile(file));
      if (request !== currentImport) return;
      plans = imported;
      try {
        localStorage.setItem(storageKey, JSON.stringify({ version: 1, plans }));
        status.textContent = 'Đã lưu mặt bằng N1/N2 trên trình duyệt này.';
      } catch {
        status.textContent = 'Đã nạp mặt bằng cho lần mở này. Trình duyệt không lưu được tệp.';
      }
      dispatchEvent(new Event('report-plans-change'));
    } catch (error) {
      if (request === currentImport) status.textContent = error.message || 'Điện thoại chưa đọc được tệp này.';
    } finally {
      if (request === currentImport) picker.value = '';
    }
  };
})();
