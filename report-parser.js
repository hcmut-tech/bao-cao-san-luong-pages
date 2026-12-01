(() => {
  const trades = {
    ceiling: {
      label: 'Trần thạch cao',
      columns: [
        ['Nhận mặt bằng', 'nhan mat bang|nhan can'],
        ['Lên xương trần', 'len khung xuong(?: tran)?|len xuong(?: tran)?|lap khung xuong(?: tran)?|xuong tran'],
        ['Bàn giao MEP', 'ban giao mep'],
        ['Đóng tấm trần', 'dong tam(?: tran)?|dong tran|lap tam tran'],
        ['Xử lý mối nối', 'xu ly moi noi|xu ly mi noi|(?:tret|ba)(?: bot)? (?:mi|moi) noi(?: chong nut)?|(?:mi|moi) noi chong nut'],
        ['Bàn giao sơn nước', 'ban giao son nuoc']
      ]
    },
    paint: {
      label: 'Sơn nước',
      columns: [
        ['Nhận mặt bằng', 'nhan mat bang|nhan can'],
        ['Bả bột lớp 1', '(?:ba|tret)(?: bot| tuong)? (?:lop|nuoc) 1'],
        ['Bả bột lớp 2', '(?:ba|tret)(?: bot| tuong)? (?:lop|nuoc) 2'],
        ['Xả bả', 'xa ba|xa bot'],
        ['Sơn lót', 'son lot'],
        ['Sơn hoàn thiện', 'son hoan thien|son phu']
      ]
    }
  };
  const jointNote = 'Trét mí nối chống nứt';
  const example = 'Tháp N1 tầng 7 căn 2 lên xương trần 30/11/26; căn 4 lên xương trần 01/12/26';
  const normalize = value => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  const jointPattern = new RegExp('\\b(?:' + trades.ceiling.columns[4][1] + ')\\b');
  const validPercent = value => value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 100;
  const datePattern = /\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?![\d/])/g;

  function workDate(value, reportDate) {
    const [day, month, writtenYear] = value.split('/');
    const year = writtenYear?.length === 2 ? '20' + writtenYear : writtenYear || reportDate?.slice(0, 4);
    if (!/^\d{4}$/.test(year || '')) return null;
    const iso = [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-');
    const parsed = new Date(iso + 'T00:00:00Z');
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso ? iso : null;
  }

  function locationNumbers(text, label) {
    const occurrence = new RegExp('\\b' + label + '\\s*(\\d+)((?:\\s*(?:,|va)\\s*(?:' + label + '\\s*)?\\d+\\b)*)', 'g');
    return [...new Set([...text.matchAll(occurrence)].flatMap(match => (match[1] + match[2]).match(/\d+/g).map(Number)))];
  }

  function readTask(text, defaultTrade) {
    const ceilingTask = text.replace(/\bban giao son nuoc\b/g, '');
    const explicitTrade = /\bthach cao\b/.test(text) ? 'ceiling' : /\bson nuoc\b/.test(ceilingTask) ? 'paint' : null;
    const joint = jointPattern.test(text);
    const byTrade = Object.fromEntries(Object.entries(trades).map(([trade, config]) => [
      trade, config.columns.flatMap(([, pattern], column) => new RegExp('\\b(?:' + pattern + ')\\b').test(text) ? [column] : [])
    ]));
    if (joint) byTrade.paint.push('joint');
    const candidates = Object.keys(byTrade).filter(trade => byTrade[trade].length);
    const trade = explicitTrade || (candidates.length === 1 ? candidates[0] : defaultTrade);
    if (!trade || byTrade[trade].length !== 1) return null;
    const column = byTrade[trade][0];
    return { trade, column, label: column === 'joint' ? jointNote : trades[trade].columns[column][0] };
  }

  function parseReport(text, defaults) {
    const reports = new Map();
    const issues = [];
    let context = {};
    const separator = /[;\n]+|\.(?!\d)|,(?=\s*(?!tang\b|can\b|thap\b|n[12]\b)[a-z])|\s+(?:voi|va)\s+(?=(?!tang\b|can\b|thap\b|n[12]\b)[a-z])/g;
    const keepGroup = (tower, floor, trade) => {
      const key = [tower, floor, trade].join('-');
      if (!reports.has(key)) reports.set(key, { tower, floor, trade, entries: [], notes: {} });
      return reports.get(key);
    };

    for (const line of text.normalize('NFC').split('\n')) {
      context = {};
      const normalized = normalize(line);
      let start = 0;
      const ranges = [...normalized.matchAll(separator)].map(match => [match.index, match.index + match[0].length]);
      ranges.push([line.length, line.length]);
      for (const [end, next] of ranges) {
        const original = line.slice(start, end).trim();
        start = next;
        if (!original) continue;

        const plain = normalize(original);
        const dates = [...plain.matchAll(datePattern)].map(([value]) => value);
        const date = dates.length ? workDate(dates[0], defaults.date) : defaults.date;
        const percentages = [...plain.matchAll(/([+-]?\d+(?:[.,]\d+)?)\s*(?:%|phan tram\b)/g)];
        const location = plain.replace(datePattern, ' ').replace(/[+-]?\d+(?:[.,]\d+)?\s*(?:%|phan tram\b)/g, ' ');
        const task = readTask(location, context.trade || defaults.trade);
        const explicitFloors = locationNumbers(location, 'tang');
        const explicitUnits = locationNumbers(location, 'can');
        const towerMatches = [...new Set([...location.matchAll(/\bn([12])\b/g)].map(match => 'N' + match[1]))];
        const tower = towerMatches[0] || context.tower || defaults.tower;
        const changesTrade = context.trade && task?.trade !== context.trade;
        const floors = explicitFloors.length ? explicitFloors : !changesTrade && context.floors?.length === 1 ? context.floors : defaults.floor ? [defaults.floor] : [];
        const apartments = explicitUnits.length ? explicitUnits : !changesTrade && !explicitFloors.length && context.apartments?.length === 1 ? context.apartments : [];
        const percent = percentages.length ? percentages[0][1].replace(',', '.') : '';
        const before = issues.length;
        if (!task) {
          issues.push({ text: original, reason: 'Công đoạn chưa rõ hoặc có nhiều công đoạn trong cùng một cụm.' });
        } else if (towerMatches.length > 1 || !floors.length || floors.some(floor => floor < 1 || floor > 99)) {
          issues.push({ text: original, reason: 'Cần ghi rõ một tháp và tầng hợp lệ.' });
        } else if (!apartments.length || apartments.some(unit => unit < 1 || unit > (tower === 'N2' ? 4 : 9))) {
          issues.push({ text: original, reason: 'Cần ghi số căn hợp lệ cho tháp này.' });
        } else if (percentages.length > 1 || (percent !== '' && !validPercent(percent))) {
          issues.push({ text: original, reason: 'Ghi một giá trị phần trăm từ 0 đến 100 cho mỗi công đoạn.' });
        } else if (dates.length > 1 || (dates.length && !date)) {
          issues.push({ text: original, reason: 'Ghi một ngày hợp lệ cho mỗi công đoạn, ví dụ 01/12/26.' });
        } else {
          for (const floor of floors) {
            const report = keepGroup(tower, floor, task.trade);
            for (const apartment of apartments) {
              const entry = report.entries.find(item => item.apartment === apartment && item.column === task.column);
              if (!entry) {
                report.entries.push({ apartment, column: task.column, date, percent, label: task.label });
              } else if (date > entry.date) {
                Object.assign(entry, { date, percent });
              } else if (date === entry.date && entry.percent === '') {
                entry.percent = percent;
              } else if (date === entry.date && percent !== '' && entry.percent !== percent) {
                issues.push({ text: original, reason: 'Căn ' + apartment + ', tầng ' + floor + ' có hai tỷ lệ cho cùng công đoạn và ngày.' });
              }
            }
          }
          context = { tower, floors, apartments, trade: task.trade };
        }
        if (issues.length > before) context = {};
      }
    }
    return { reports: [...reports.values()], issues };
  }

  globalThis.ReportTasks = { trades, example, parseReport, validPercent };
})();
