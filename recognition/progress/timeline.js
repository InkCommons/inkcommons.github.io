// The original milestone figures remain available without JavaScript or JSON.
(() => {
  const scale = document.getElementById('scale');
  const originals = [...document.querySelectorAll('figure svg')];
  const hour = 3600000;
  const zone = 'Europe/Brussels';
  const ns = 'http://www.w3.org/2000/svg';

  function element(tag, attributes, text) {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    if (text) node.textContent = text;
    return node;
  }

  function draw(svg, samples, time, lang) {
    const dates = samples.map(row => Date.parse(row.published));
    // Whole six-hour intervals, anchored to the start of the first local day.
    const anchor = Date.parse(samples[0].published.replace(/T.{8}/, 'T00:00:00'));
    const step = 6 * hour;
    const start = anchor + Math.floor((dates[0] - anchor) / step) * step;
    const end = anchor + Math.ceil((dates.at(-1) - anchor) / step) * step;
    const position = stamp => 80 + 530 * (stamp - start) / (end - start);
    const xs = dates.map((stamp, i) => time ? position(stamp) : 120 + 440 * i / (dates.length - 1));
    svg.setAttribute('viewBox', '0 0 660 296');
    svg.querySelector('.ticks')?.remove();
    const ticks = element('g', {class: 'ticks axis', 'text-anchor': 'middle'});
    const day = new Intl.DateTimeFormat(lang, {timeZone: zone, day: 'numeric', month: 'short'});
    if (time) {
      for (let t = start; t <= end; t += step) {
        const x = position(t);
        const clock = new Intl.DateTimeFormat('en-GB', {timeZone: zone, hour: '2-digit', minute: '2-digit'}).format(t);
        ticks.append(element('path', {d: 'M'+x+' 30V230', class: 'grid'}));
        ticks.append(element('text', {x, y: 254}, clock));
        if (t === start || clock === '00:00') ticks.append(element('text', {x, y: 279}, day.format(t)));
      }
    }
    svg.append(ticks);
    const series = svg.querySelectorAll('polyline');
    const groups = svg.querySelectorAll('.points');
    series.forEach((line, j) => {
      const points = samples.map(({cer}, i) => {
        const y = 230 - 40 * (Array.isArray(cer) ? cer[j] : cer);
        const dot = groups[j].children[i];
        dot.setAttribute('cx', xs[i]);
        dot.setAttribute('cy', y);
        return xs[i] + ',' + y;
      });
      line.setAttribute('points', points.join(' '));
    });
    const labels = svg.querySelector('.labels').children;
    samples.forEach(({cer}, i) => {
      const label = labels[i];
      label.setAttribute('x', xs[i]);
      label.setAttribute('y', time ? (Array.isArray(cer) ? 58 : 230 - 40 * cer - 33) : 256);
      if (!Array.isArray(cer)) {
        const value = labels[i + samples.length];
        value.setAttribute('x', xs[i] + (time && i === 1 ? 12 : 0));
        value.setAttribute('y', 230 - 40 * cer - 12);
      }
    });
  }

  fetch('results.json?v=2').then(response => response.json()).then(data => {
    const series = [data.robustness, data.syntheticGuard];
    const tables = document.querySelectorAll('table');
    const headerRows = [tables[0].querySelectorAll('tbody th'), tables[1].querySelectorAll('thead th:not(:first-child)')];
    function update() {
      const time = scale.querySelector('[value="time"]').matches(':checked');
      const lang = document.documentElement.lang;
      const format = new Intl.DateTimeFormat(lang, {timeZone: zone, year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
      series.forEach((samples, i) => {
        draw(originals[i], samples, time, lang);
        samples.forEach(({published}, j) => {
          const cell = headerRows[i][j];
          const stamp = cell.querySelector('time') || document.createElement('time');
          stamp.dateTime = published;
          stamp.textContent = format.format(Date.parse(published));
          cell.append(stamp);
        });
      });
      scale.querySelector('[data-i18n="progress.timeNote"]').toggleAttribute('hidden', !time);
      scale.querySelector('[data-i18n="progress.stepsNote"]').toggleAttribute('hidden', time);
      scale.hidden = false;
    }
    update();
    scale.addEventListener('change', update);
    window.addEventListener('inkcommons-language', update);
  }).catch(error => console.warn('Using static milestone plots', error));
})();
