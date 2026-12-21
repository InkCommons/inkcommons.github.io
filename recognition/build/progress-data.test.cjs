const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', 'progress');
test('published milestones keep comparable protocols separate', () => {
  const data = JSON.parse(fs.readFileSync(path.join(root, 'results.json'), 'utf8'));
  assert.deepEqual(data.robustness.map(x => x.cer), [3.68, 2.40, 1.98]);
  assert.deepEqual(data.syntheticGuard.map(x => x.cer), [[3.38, 3.71, 2.68], [2.95, 2.32, 0.56]]);
  assert.deepEqual(data.robustness.map(x => x.model), ['M2.7b', 'M2.8', 'M2.9']);
  assert(data.sources.every(s => s.includes('b58a2c27dc46857e4fe0d99168be0efed80cd789')));
});

test('page provides accessible plots, values and methodological limits', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.equal((html.match(/<svg\b/g) || []).length, 2);
  assert.equal((html.match(/<table\b/g) || []).length, 2);
  assert.match(html, /data-i18n="progress\.milestones"/);
  assert.match(html, /data-i18n="progress\.limit"/);
  assert.match(html, /results\.json/);
  const data = JSON.parse(fs.readFileSync(path.join(root, 'results.json'), 'utf8'));
  const lines = [...html.matchAll(/<polyline class="line [abc]" points="([^"]+)"/g)];
  const ys = lines.map(line => line[1].split(' ').map(point => Number(point.split(',')[1])));
  const toY = value => 230 - value * 40;
  const expected = [data.robustness.map(x => x.cer), ...[0, 1, 2].map(i => data.syntheticGuard.map(x => x.cer[i]))];
  assert.equal(ys.length, expected.length);
  expected.forEach((values, i) => values.forEach((v, j) => assert(Math.abs(ys[i][j] - toY(v)) < 0.001)));
  for (const value of [...data.robustness.map(x => x.cer), ...data.syntheticGuard.flatMap(x => x.cer)]) {
    assert(html.includes(value.toFixed(2) + '%'), `missing table value ${value}`);
  }
});

test('both plots have strictly increasing dated releases with evidence', () => {
  const data = JSON.parse(fs.readFileSync(path.join(root, 'results.json'), 'utf8'));
  for (const series of [data.robustness, data.syntheticGuard]) {
    let last = 0;
    for (const sample of series) {
      const t = Date.parse(sample.published);
      assert(t > last);
      assert.match(sample.cardCommit, /^[a-f0-9]{40}$/);
      last = t;
    }
  }
  assert.equal(data.robustness.at(-1).published, data.syntheticGuard[0].published);
});
