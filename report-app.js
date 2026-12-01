(() => {
  const $ = selector => document.querySelector(selector);
  const { trades, example, parseReport, validPercent } = ReportTasks;
  const key = 'daily-production-report-v3';
  const localDate = () => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };
  const fields = ['date', 'tower', 'source', 'foreman', 'workers', 'notes'];
  let reports = [];
  let issues = [];
  const urls = new Set();

  function values() {
    return Object.fromEntries(fields.map(name => [name, $('#' + name).value.trim()]));
  }

  function save() {
    try {
      localStorage.setItem(key, JSON.stringify({ fields: values(), reports, issues }));
    } catch {
      status('Thiết bị không lưu được bản nháp. Bạn vẫn có thể tải ảnh.');
    }
  }

  function load() {
    $('#date').value = localDate();
    try {
      const saved = JSON.parse(localStorage.getItem(key) || 'null');
      if (saved) {
        for (const name of fields) if (saved.fields?.[name]) $('#' + name).value = saved.fields[name];
        reports = saved.reports || [];
        for (const report of reports) {
          report.date ||= saved.fields?.date || localDate();
          for (const entry of report.entries) entry.date ||= report.date;
        }
        issues = saved.issues || [];
        return;
      }
      const legacy = JSON.parse(localStorage.getItem('daily-production-report-v2') || 'null');
      if (!legacy?.common) return;
      for (const name of ['date', 'foreman', 'workers', 'notes']) {
        if (legacy.common[name]) $('#' + name).value = legacy.common[name];
      }
      const tower = legacy.common.tower?.endsWith('N1') ? 'N1' : 'N2';
      const trade = trades[legacy.common.trade] ? legacy.common.trade : 'paint';
      const report = { tower, floor: Number(legacy.common.floor), trade, date: $('#date').value, entries: [], notes: {} };
      $('#tower').value = tower;
      if (report.floor) $('#manual-floor').value = report.floor;
      $('#manual-trade').value = trade;
      for (const [apartment, unit] of Object.entries(legacy.data || {})) {
        if (unit.note?.trim()) report.notes[apartment] = unit.note.trim();
        for (const [column, percent] of Object.entries(unit.values || {})) {
          if (validPercent(percent) && trades[trade].columns[column]) {
            report.entries.push({ apartment: Number(apartment), column: Number(column), date: report.date, percent, label: trades[trade].columns[column][0] });
          }
        }
      }
      if (report.entries.length || Object.keys(report.notes).length) {
        reports.push(report);
        save();
      }
    } catch {
      status('Không đọc được bản nháp đã lưu.');
    }
  }

  function status(message) {
    $('#status').textContent = message;
    $('#status').hidden = !message;
  }

  function renderIssues() {
    $('#review').hidden = !issues.length;
    const items = issues.map(issue => {
      const item = document.createElement('li');
      item.textContent = issue.reason + ' “' + issue.text + '”';
      return item;
    });
    $('#issues-list').replaceChildren(...items);
  }

  const sameReport = (left, right) => left.tower === right.tower && left.floor === right.floor && left.trade === right.trade;
  const sameCell = (left, right) => left.apartment === right.apartment && left.column === right.column;
  const missingFloor = report => !report.floor;
  const reportName = report => 'Tháp ' + report.tower + ' · Tầng ' + (report.floor || 'chưa nhập') + ' · ' + trades[report.trade].label;

  function renderReport(report) {
    const card = $('#report-template').content.firstElementChild.cloneNode(true);
    const find = selector => card.querySelector(selector);
    const feedback = find('.report-status');
    const preview = find('.preview');
    const download = find('.download');
    const share = find('.share');
    const form = find('.entry-form');
    const notes = form.elements.note;
    form.elements.workDate.value = $('#date').value || report.date;
    const title = find('h3');
    let serial = 0;
    let file;
    let previewUrl;
    title.textContent = reportName(report);
    const count = Math.max(report.tower === 'N2' ? 4 : 9, ...report.entries.map(entry => entry.apartment), ...Object.keys(report.notes).map(Number));
    form.elements.apartment.replaceChildren(...Array.from({ length: count }, (_, index) => new Option('Căn ' + (index + 1), index + 1)));
    const availableColumns = trades[report.trade].columns.map(([label], column) => new Option(label, column));
    if (report.trade === 'paint') availableColumns.push(new Option('Trét mí nối chống nứt', 'joint'));
    form.elements.column.replaceChildren(...availableColumns, new Option('Chỉ ghi chú căn', 'note'));
    form.elements.apartment.onchange = () => {
      notes.value = report.notes[form.elements.apartment.value] || '';
    };
    form.elements.apartment.onchange();

    async function refreshImage() {
      const request = ++serial;
      share.hidden = true;
      download.hidden = true;
      if (missingFloor(report)) {
        feedback.textContent = 'Chọn tầng cho bản nháp trước khi tạo ảnh.';
        return;
      }
      if (!report.entries.length && !Object.keys(report.notes).length) {
        preview.hidden = true;
        feedback.textContent = 'Thêm công đoạn hoặc ghi chú cho căn để tạo ảnh.';
        return;
      }
      feedback.textContent = 'Đang tạo ảnh…';
      try {
        const meta = { ...values(), date: report.date || $('#date').value || localDate() };
        const png = await createReportImage(report, meta);
        if (request !== serial || !card.isConnected) return;
        if (previewUrl) {
          URL.revokeObjectURL(previewUrl);
          urls.delete(previewUrl);
        }
        previewUrl = URL.createObjectURL(png);
        urls.add(previewUrl);
        const fileName = 'bao-cao-' + report.tower + '-tang-' + report.floor + '-' + (report.trade === 'paint' ? 'son-nuoc' : 'thach-cao') + '-' + meta.date + '.png';
        file = new File([png], fileName, { type: 'image/png' });
        download.download = fileName;
        download.href = preview.href = previewUrl;
        const image = find('img');
        image.src = previewUrl;
        image.alt = reportName(report);
        download.hidden = preview.hidden = false;
        share.hidden = !navigator.canShare?.({ files: [file] });
        const plan = globalThis.ReportPlanKit.get(report.tower);
        feedback.textContent = report.tower === 'N1' && report.floor >= 5 && report.floor <= 18 && plan && !plan.layout.outlines
          ? 'Nạp tệp mặt bằng mới để tô theo viền căn N1.'
          : 'Ảnh đã sẵn sàng.';
      } catch {
        if (request === serial) feedback.textContent = 'Không tạo được ảnh. Hãy tải lại trang và thử lại.';
      }
    }

    function renderEntries() {
      const rows = [...report.entries].sort((a, b) => a.apartment - b.apartment).map(entry => {
        const row = document.createElement('div');
        row.className = 'entry';
        const label = document.createElement('span');
        label.textContent = 'Căn ' + entry.apartment + ' · ' + entry.label;
        const dateInput = document.createElement('input');
        Object.assign(dateInput, { type: 'date', required: true, value: entry.date });
        dateInput.setAttribute('aria-label', 'Ngày thi công cho ' + label.textContent);
        dateInput.onchange = () => {
          if (!dateInput.value || !dateInput.checkValidity()) {
            dateInput.value = entry.date;
            return;
          }
          entry.date = dateInput.value;
          save();
          refreshImage();
        };
        const input = document.createElement('input');
        Object.assign(input, { type: 'number', min: '0', max: '100', step: 'any', inputMode: 'decimal', placeholder: '%', value: entry.percent });
        input.setAttribute('aria-label', 'Phần trăm cho ' + label.textContent);
        input.onchange = () => {
          if (!input.checkValidity()) {
            input.reportValidity();
            input.value = entry.percent;
            return;
          }
          entry.percent = input.value;
          save();
          refreshImage();
        };
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = 'Xóa';
        remove.setAttribute('aria-label', 'Xóa ' + label.textContent);
        remove.onclick = () => {
          report.entries.splice(report.entries.indexOf(entry), 1);
          save();
          renderEntries();
          refreshImage();
        };
        row.append(label, dateInput, input, remove);
        return row;
      });
      find('.entries').replaceChildren(...rows);
    }

    if (missingFloor(report)) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      label.textContent = 'Tầng của bản nháp';
      Object.assign(input, { type: 'number', min: '1', max: '99', step: '1', inputMode: 'numeric' });
      input.onchange = () => {
        if (!input.value || !input.reportValidity()) return;
        report.floor = Number(input.value);
        label.remove();
        title.textContent = reportName(report);
        save();
        refreshImage();
      };
      label.append(input);
      title.after(label);
    }

    share.onclick = async () => {
      try {
        await navigator.share({ files: [file], title: reportName(report) });
      } catch (error) {
        if (error.name !== 'AbortError') feedback.textContent = 'Bạn có thể chọn Tải PNG để lưu ảnh rồi gửi.';
      }
    };

    form.onsubmit = event => {
      event.preventDefault();
      const apartment = Number(form.elements.apartment.value);
      const selected = form.elements.column.value;
      if (notes.value.trim()) report.notes[apartment] = notes.value.trim();
      else delete report.notes[apartment];
      if (selected !== 'note') {
        const column = selected === 'joint' ? selected : Number(selected);
        const label = form.elements.column.selectedOptions[0].textContent;
        const percent = form.elements.percent.value;
        const date = form.elements.workDate.value || $('#date').value || report.date;
        const newEntry = { apartment, column, label, date, percent };
        const existing = report.entries.find(entry => sameCell(entry, newEntry));
        if (existing) Object.assign(existing, newEntry);
        else report.entries.push(newEntry);
      }
      form.elements.percent.value = '';
      save();
      renderEntries();
      refreshImage();
    };

    renderEntries();
    return { card, refreshImage };
  }

  function renderReports() {
    const rendered = reports.map(renderReport);
    $('#results').hidden = !rendered.length;
    $('#reports').replaceChildren(...rendered.map(result => result.card));
    urls.forEach(url => URL.revokeObjectURL(url));
    urls.clear();
    for (const result of rendered) result.refreshImage();
  }

  $('#sample').onclick = () => {
    const quote = $('#sample-text');
    quote.hidden = !quote.hidden;
    quote.textContent = example;
    $('#sample').textContent = quote.hidden ? 'Xem ví dụ' : 'Ẩn ví dụ';
  };

  $('#daily-form').onsubmit = event => {
    event.preventDefault();
    const meta = values();
    if (!meta.source) {
      status('Hãy nhập đầu việc cuối ngày.');
      return;
    }
    const result = parseReport(meta.source, { tower: meta.tower, date: meta.date });
    issues = result.issues;
    renderIssues();
    if (!result.reports.length) {
      status('Chưa nhận ra đầu việc nào để tạo ảnh.');
      save();
      return;
    }
    for (const report of result.reports) {
      report.date = meta.date;
      const previous = reports.find(draft => sameReport(draft, report));
      if (!previous) continue;
      report.notes = { ...previous.notes };
      for (const entry of previous.entries) {
        const updated = report.entries.find(newEntry => sameCell(newEntry, entry));
        if (!updated) {
          report.entries.push(entry);
        } else if (entry.date > updated.date || (entry.date === updated.date && updated.percent === '')) {
          Object.assign(updated, entry);
        }
      }
    }
    reports = [...result.reports, ...reports.filter(previous => !result.reports.some(report => sameReport(previous, report)))];
    save();
    renderReports();
    status('Đã lập ' + result.reports.length + ' phiếu từ ghi chú.' + (issues.length ? ' Xem lại các dòng báo bên dưới trước khi gửi.' : ''));
  };

  $('#manual-form').onsubmit = event => {
    event.preventDefault();
    const report = { floor: Number($('#manual-floor').value), trade: $('#manual-trade').value, tower: $('#tower').value, date: $('#date').value || localDate(), entries: [], notes: {} };
    const index = reports.findIndex(previous => sameReport(previous, report));
    if (index === -1) {
      reports.push(report);
      save();
      renderReports();
    }
    const card = $('#reports').children[index === -1 ? reports.length - 1 : index];
    card.querySelector('details').open = true;
    card.scrollIntoView({ block: 'start' });
  };

  for (const name of fields) {
    $('#' + name).addEventListener('input', save);
    if (['date', 'foreman', 'workers', 'notes'].includes(name)) {
      $('#' + name).addEventListener('change', () => {
        renderReports();
      });
    }
  }
  load();
  renderIssues();
  renderReports();
  addEventListener('report-plans-change', renderReports);
  if ('serviceWorker' in navigator && ['http:', 'https:'].includes(location.protocol)) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
})();
