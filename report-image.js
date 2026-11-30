(() => {
  const width = 1200;
  const sheetHeight = 848;
  const blue = '#147c9c';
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

  function drawTable(context, report, meta, bounds) {
    const [x, y, tableWidth, tableHeight] = bounds;
    const titleHeight = 29;
    const headerHeight = 42;
    const firstWidth = 35;
    const colWidth = (tableWidth - firstWidth) / 6;
    const rowHeight = (tableHeight - titleHeight - headerHeight) / 9;
    const columns = ['Căn', ...ReportTasks.trades[report.trade].columns.map(([label]) => label)];
    const date = meta.date.split('-').reverse().join('/');
    context.fillStyle = '#fff';
    context.fillRect(x, y, tableWidth, tableHeight);
    context.strokeStyle = '#565e60';
    context.lineWidth = 0.8;
    context.strokeRect(x, y, tableWidth, titleHeight);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    heading(context, 'TẦNG ' + report.floor + '  ·  THÁP ' + report.tower + '  ·  ' + date, x + tableWidth / 2, y + titleHeight / 2);
    columns.forEach((label, index) => {
      const left = index === 0 ? x : x + firstWidth + (index - 1) * colWidth;
      const cellWidth = index === 0 ? firstWidth : colWidth;
      const headerTop = y + titleHeight;
      context.fillStyle = headers[index];
      context.fillRect(left, headerTop, cellWidth, headerHeight);
      context.strokeRect(left, headerTop, cellWidth, headerHeight);
      context.font = 'bold 12px Arial, sans-serif';
      context.fillStyle = '#20292b';
      const lines = wrap(context, label, cellWidth - 8);
      lines.forEach((line, lineIndex) => context.fillText(line, left + cellWidth / 2, headerTop + headerHeight / 2 + (lineIndex - (lines.length - 1) / 2) * 13));

      for (let apartment = 1; apartment <= 9; apartment++) {
        const rowTop = headerTop + headerHeight + (apartment - 1) * rowHeight;
        const entry = report.entries.find(item => item.apartment === apartment && item.column === index - 1);
        if (entry) {
          context.fillStyle = '#e6f7fb';
          context.fillRect(left + 1, rowTop + 1, cellWidth - 2, rowHeight - 2);
        }
        context.strokeStyle = '#565e60';
        context.strokeRect(left, rowTop, cellWidth, rowHeight);
        if (index === 0 || entry) {
          context.fillStyle = entry ? blue : '#242929';
          context.font = (entry ? 'bold ' : '') + '13px Arial, sans-serif';
          const value = index === 0 ? apartment : entry.percent === '' ? '—' : Number(entry.percent).toLocaleString('vi-VN') + '%';
          context.fillText(String(value), left + cellWidth / 2, rowTop + rowHeight / 2);
        }
        if (entry) {
          context.strokeStyle = blue;
          context.strokeRect(left + 2, rowTop + 2, cellWidth - 4, rowHeight - 4);
        }
      }
    });
    context.textAlign = 'left';
    context.textBaseline = 'alphabetic';
  }

  function markApartments(context, report, plan) {
    const active = new Set([...report.entries.map(entry => entry.apartment), ...Object.keys(report.notes).map(Number)]);
    for (const apartment of active) {
      const marker = plan.markers[apartment - 1];
      if (!marker) continue;
      const outline = plan.outlines?.[apartment - 1];
      if (outline) {
        context.beginPath();
        outline.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
        context.closePath();
        context.fillStyle = '#2ba7cf16';
        context.fill();
        context.lineJoin = 'round';
        context.lineWidth = 4;
        context.strokeStyle = blue;
        context.stroke();
      }
      const [x, y] = marker;
      context.fillStyle = blue;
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
    for (const entry of report.entries) {
      if (!byApartment.has(entry.apartment)) byApartment.set(entry.apartment, []);
      byApartment.get(entry.apartment).push(entry.label + (entry.percent === '' ? ' (chưa ghi %)' : ' ' + Number(entry.percent).toLocaleString('vi-VN') + '%'));
    }
    for (const [apartment, note] of Object.entries(report.notes)) {
      const key = Number(apartment);
      if (!byApartment.has(key)) byApartment.set(key, []);
      byApartment.get(key).push(note);
    }
    const notes = [...byApartment].sort(([a], [b]) => a - b).map(([apartment, tasks]) => 'Căn ' + apartment + ' · ' + tasks.join(' · '));
    if (meta.foreman) notes.push('Người báo cáo · ' + meta.foreman);
    if (meta.workers !== '') notes.push('Nhân lực · ' + meta.workers + ' người');
    if (meta.notes) notes.push(meta.notes);
    return notes;
  }

  async function createImage(report, meta) {
    const floorSupported = report.floor >= 5 && report.floor <= 18;
    const drawing = floorSupported ? await planFor(report.tower) : null;
    const plan = drawing?.layout;
    const [notesX, notesY, notesWidth, notesSpace] = drawing ? plan.notes : [32, 514, 1136, 0];
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    const notes = reportNotes(report, meta);
    context.font = '15px Arial, sans-serif';
    const previewLines = notes.flatMap(note => wrap(context, note, notesWidth));
    const belowSheet = drawing && (previewLines.length * 20 + 55 > notesSpace);
    const lines = belowSheet ? notes.flatMap(note => wrap(context, note, 1136)) : previewLines;
    const height = !drawing ? notesY + lines.length * 20 + 65 : sheetHeight + (belowSheet ? lines.length * 20 + 72 : 0);
    canvas.width = width * 2;
    canvas.height = height * 2;
    context.scale(2, 2);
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
    const x = belowSheet ? 32 : notesX;
    let y = belowSheet ? sheetHeight + 30 : notesY;
    heading(context, ReportTasks.trades[report.trade].label.toUpperCase(), x, y);
    y += 26;
    context.font = '15px Arial, sans-serif';
    context.fillStyle = '#253435';
    lines.forEach(line => {
      context.fillText(line, x, y);
      y += 20;
    });
    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG')), 'image/png');
    });
  }

  globalThis.createReportImage = createImage;
})();
