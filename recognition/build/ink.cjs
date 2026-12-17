module.exports = async function drawHi(page) {
  const pad = page.locator("#pad");
  await pad.scrollIntoViewIfNeeded();
  const { x, y } = await pad.boundingBox();
  // Synthetic “hi” with separate pen lifts before the i and its dot.
  for (const stroke of [
    [[50, 30], [48, 80], [47, 125], [48, 90], [57, 76], [67, 74], [76, 85], [77, 118], [81, 124], [90, 123], [100, 115]],
    [[102, 78], [101, 113], [103, 122], [110, 126], [117, 122]],
    [[104, 52], [105, 51]],
  ]) {
    const [[startX, startY], ...rest] = stroke;
    await page.mouse.move(x + startX, y + startY);
    await page.mouse.down();
    for (const [dx, dy] of rest) await page.mouse.move(x + dx, y + dy);
    await page.mouse.up();
  }
};
