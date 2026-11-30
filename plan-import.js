(() => {
  const storageKey = 'report-plan-kit-v1';
  const towers = ['N1', 'N2'];
  const maxBytes = 1_600_000;
  const picker = document.querySelector('#plan-file');
  const status = document.querySelector('#plan-status');
  const section = document.querySelector('#plan-settings');
  let plans = null;

  function isPoint(point) {
    return Array.isArray(point) && point.length === 2 && point.every(n => Number.isInteger(n) && n >= 0 && n <= 1200);
  }

  function isBox(box) {
    return Array.isArray(box) && box.length === 4 && box.every(n => Number.isInteger(n) && n >= 0 && n <= 1200)
      && box[2] >= 80 && box[3] >= 80;
  }

  function isPlan(plan) {
    if (typeof plan?.image !== 'string' || !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(plan.image)) return false;
    const layout = plan.layout;
    if (!isBox(layout?.table) || !isBox(layout?.notes)) return false;
    if (!Array.isArray(layout.markers) || !layout.markers.length || layout.markers.length > 9 || !layout.markers.every(isPoint)) return false;
    return layout.outlines === undefined || (Array.isArray(layout.outlines)
      && layout.outlines.length === layout.markers.length
      && layout.outlines.every(outline => Array.isArray(outline) && outline.length >= 3 && outline.length <= 40 && outline.every(isPoint)));
  }

  function readKit(text) {
    if (!text || text.length > maxBytes) return null;
    const kit = JSON.parse(text);
    if (kit.version !== 1 || !towers.every(tower => isPlan(kit.plans?.[tower]))) return null;
    return Object.fromEntries(towers.map(tower => [tower, kit.plans[tower]]));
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
    const file = picker.files[0];
    if (!file) return;
    try {
      const imported = file.size <= maxBytes && readKit(await file.text());
      if (!imported) throw new Error('Invalid plan kit');
      plans = imported;
      try {
        localStorage.setItem(storageKey, JSON.stringify({ version: 1, plans }));
        status.textContent = 'Đã lưu mặt bằng N1/N2 trên trình duyệt này.';
      } catch {
        status.textContent = 'Đã nạp mặt bằng cho lần mở này. Trình duyệt không lưu được tệp.';
      }
      dispatchEvent(new Event('report-plans-change'));
    } catch {
      status.textContent = 'Tệp chưa đúng. Hãy chọn tệp mat-bang-n1-n2.json.';
    } finally {
      picker.value = '';
    }
  };
})();
