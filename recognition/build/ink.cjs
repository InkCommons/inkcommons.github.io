exports.hi = () => {
  // Synthetic “hi” with separate pen lifts before the i and its dot.
  return [
    [[50, 30], [48, 80], [47, 125], [48, 90], [57, 76], [67, 74], [76, 85], [77, 118], [81, 124], [90, 123], [100, 115]],
    [[102, 78], [101, 113], [103, 122], [110, 126], [117, 122]],
    [[104, 52], [105, 51]],
  ];
};

exports.ete = lastAccent => {
  const e = x => [[0, 96], [19, 90], [26, 80], [23, 74], [15, 75], [6, 85],
    [4, 104], [10, 115], [22, 120], [35, 114], [43, 104]].map(([dx, y]) => [x + dx, y]);
  const accent = x => [[x + 14, 45], [x + 26, 31]];
  return [
    e(50), accent(50),
    [[99, 35], [96, 74], [94, 105], [97, 118], [108, 120], [117, 115], [125, 104]],
    [[81, 70], [114, 69]],
    e(125), lastAccent ?? accent(125),
  ];
};

exports.drawHi = page => draw(page, exports.hi());
exports.drawEte = (page, lastAccent) => draw(page, exports.ete(lastAccent));

async function draw(page, strokes) {
  const pad = page.locator("#pad");
  await pad.scrollIntoViewIfNeeded();
  const { x, y } = await pad.boundingBox();
  for (const stroke of strokes) {
    const [[startX, startY], ...rest] = stroke;
    await page.mouse.move(x + startX, y + startY);
    await page.mouse.down();
    for (const [dx, dy] of rest) await page.mouse.move(x + dx, y + dy);
    await page.mouse.up();
  }
}
