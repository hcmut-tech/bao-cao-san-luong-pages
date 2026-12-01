(() => {
  const width = 1200;
  const sheetHeight = 848;
  const orange = '#a4480b';
  const headers = ['#fff17b', '#f6e4d7', '#dfeef9', '#dcebc7', '#42b4e4', '#ffd265', '#acd56f'];
  const loaded = new Map();

  function planFor(tower) {
    const plan = ReportPlanKit.get(tower);
    if (!plan) return Promise.resolve(null);
    if (loaded.get(tower)?.plan !== plan) {
      const loadedImage = new Promise(resolve => {
        const image = new Image();
        image.onload = () => resolve({ image, layout: plan.layout });
        image.onerror = () => resolve(null);
        image.src = plan.image;
      });
      loaded.set(tower, { plan, loadedImage });
    }
    return loaded.get(tower).loadedImage;
  }

  function wrap(context, text, maxWidth) {
    const lines = [];
    for (const paragraph of text.split('\n')) {
      let line = '';
      for (const word of paragraph.split(/\s+/)) {
        if (!word) continue;
        const combined = line ? line + ' ' + word : word;
        if (context.measureText(combined).width <= maxWidth) {
          line = combined;
        } else {
          if (line) lines.push(line);
          line = '';
          for (const character of word) {
            if (line && context.measureText(line + character).width > maxWidth) {
              lines.push(line);
              line = '';
            }
            line += character;
          }
        }
      }
      lines.push(line);
    }
    return lines;
  }

  function heading(context, text, x, y, bold = true) {
    context.font = (bold ? 'bold ' : '') + '16px Arial, sans-serif';
    context.fillStyle = '#172426';
    context.fillText(text, x, y);
  }

  function formatDate(iso, short = false) {
    const [year, month, day] = iso.split('-');
    return day + '/' + month + '/' + (short ? year.slice(-2) : year);
  }

  function drawTable(context, report, meta, bounds) {
    const [x, y, tableWidth, tableHeight] = bounds;
    const titleHeight = 29;
    const headerHeight = 42;
    const firstWidth = 35;
    const colWidth = (tableWidth - firstWidth) / 6;
    const rowHeight = (tableHeight - titleHeight - headerHeight) / 9;
    const columns = ['Căn', ...ReportTasks.trades[report.trade].columns.map(([label]) => label)];
    const date = formatDate(meta.date);
    context.fillStyle = '#fff';
    context.fillRect(x, y, tableWidth, tableHeight);
    context.strokeStyle = '#565e60';
    context.lineWidth = 0.8;
    context.strokeRect(x, y, tableWidth, titleHeight);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    heading(context, 'TẦNG ' + report.floor + '  ·  THÁP ' + report.tower + '  ·  NGÀY ' + date, x + tableWidth / 2, y + titleHeight / 2);
    columns.forEach((label, index) => {
      const left = index === 0 ? x : x + firstWidth + (index - 1) * colWidth;
      const cellWidth = index === 0 ? firstWidth : colWidth;
      const headerTop = y + titleHeight;
      context.fillStyle = headers[index];
      context.fillRect(left, headerTop, cellWidth, headerHeight);
      context.strokeStyle = '#565e60';
      context.strokeRect(left, headerTop, cellWidth, headerHeight);
      context.font = 'bold 12px Arial, sans-serif';
      context.fillStyle = '#20292b';
      const lines = wrap(context, label, cellWidth - 8);
      lines.forEach((line, lineIndex) => context.fillText(line, left + cellWidth / 2, headerTop + headerHeight / 2 + (lineIndex - (lines.length - 1) / 2) * 13));

      for (let apartment = 1; apartment <= 9; apartment++) {
        const rowTop = headerTop + headerHeight + (apartment - 1) * rowHeight;
        const entry = report.entries.find(item => item.apartment === apartment && item.column === index - 1);
        if (entry) {
          context.fillStyle = '#ffe0be';
          context.fillRect(left + 1, rowTop + 1, cellWidth - 2, rowHeight - 2);
        }
        context.strokeStyle = '#565e60';
        context.strokeRect(left, rowTop, cellWidth, rowHeight);
        if (index === 0 || entry) {
          context.fillStyle = entry ? '#69330e' : '#242929';
          context.font = (entry ? 'bold ' : '') + '13px Arial, sans-serif';
          const value = index === 0 ? apartment : formatDate(entry.date || meta.date, true);
          context.fillText(String(value), left + cellWidth / 2, rowTop + rowHeight / 2);
        }
      }
    });
    context.textAlign = 'left';
    context.textBaseline = 'alphabetic';
  }

  function markApartments(context, report, plan) {
    const active = new Set(report.entries.map(entry => entry.apartment));
    for (const apartment of active) {
      const marker = plan.markers[apartment - 1];
      if (!marker) continue;
      const outline = plan.outlines?.[apartment - 1];
      const [x, y] = marker;
      context.beginPath();
      if (outline) {
        outline.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
        context.closePath();
      } else {
        context.arc(x, y, 21, 0, Math.PI * 2);
      }
      context.fillStyle = 'rgba(250, 140, 32, .39)';
      context.fill();
      context.lineJoin = 'round';
      context.lineWidth = 2;
      context.strokeStyle = orange;
      context.stroke();
      context.fillStyle = orange;
      context.fillRect(x - 24, y - 10, 48, 21);
      context.font = 'bold 12px Arial, sans-serif';
      context.textAlign = 'center';
      context.fillStyle = '#fff';
      context.fillText('CĂN ' + apartment, x, y + 5);
      context.textAlign = 'left';
    }
  }

  function reportNotes(report, meta) {
    const byApartment = new Map();
    const completed = [...report.entries].sort((a, b) => a.apartment - b.apartment || (a.date || meta.date).localeCompare(b.date || meta.date));
    for (const entry of completed) {
      if (!byApartment.has(entry.apartment)) byApartment.set(entry.apartment, []);
      const percent = entry.percent === '' ? '' : ' ' + Number(entry.percent).toLocaleString('vi-VN') + '%';
      byApartment.get(entry.apartment).push(formatDate(entry.date || meta.date, true) + ' · ' + entry.label + percent);
    }
    for (const [apartment, note] of Object.entries(report.notes)) {
      const key = Number(apartment);
      if (!byApartment.has(key)) byApartment.set(key, []);
      byApartment.get(key).push(note);
    }
    const notes = [...byApartment].sort(([a], [b]) => a - b)
      .flatMap(([apartment, tasks]) => tasks.map(task => 'Căn ' + apartment + ' · ' + task));
    if (meta.foreman) notes.push('Người báo cáo · ' + meta.foreman);
    if (meta.workers !== '') notes.push('Nhân lực · ' + meta.workers + ' người');
    if (meta.notes) notes.push('Ghi chú chung · ' + meta.notes);
    return notes;
  }

  async function createImage(report, meta) {
    const floorSupported = report.floor >= 5 && report.floor <= 18;
    const drawing = floorSupported ? await planFor(report.tower) : null;
    const plan = drawing?.layout;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    const notesX = 32;
    const notesTop = drawing ? sheetHeight + 4 : 494;
    const notesWidth = width - notesX * 2;
    context.font = '16px Arial, sans-serif';
    const lines = reportNotes(report, meta).flatMap(note => wrap(context, note, notesWidth - 36));
    const notesHeight = 58 + lines.length * 22;
    const height = notesTop + notesHeight + 22;
    // Keep long reports within the canvas pixel limit on mobile.
    const scale = Math.min(2, Math.sqrt(15_000_000 / (width * height)));
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    context.scale(scale, scale);
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    if (drawing) {
      context.drawImage(drawing.image, 0, 0, width, sheetHeight);
      markApartments(context, report, plan);
    } else {
      heading(context, 'BÁO CÁO SẢN LƯỢNG NGÀY', 32, 44);
      heading(context, floorSupported ? 'Chưa nạp mặt bằng. Phiếu hiển thị bảng tiến độ và ghi chú.' : 'Mặt bằng mẫu áp dụng cho tầng 5–18.', 32, 72, false);
    }
    drawTable(context, report, meta, drawing ? plan.table : [32, 94, 1136, 380]);
    context.fillStyle = '#fff7ed';
    context.fillRect(notesX, notesTop, notesWidth, notesHeight);
    context.fillStyle = orange;
    context.fillRect(notesX, notesTop, 4, notesHeight);
    const x = notesX + 18;
    let y = notesTop + 28;
    heading(context, 'GHI CHÚ THI CÔNG · ' + ReportTasks.trades[report.trade].label.toUpperCase(), x, y);
    y += 24;
    context.font = '16px Arial, sans-serif';
    context.fillStyle = '#253435';
    lines.forEach(line => {
      context.fillText(line, x, y);
      y += 22;
    });
    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG')), 'image/png');
    });
  }

  globalThis.createReportImage = createImage;
})();
