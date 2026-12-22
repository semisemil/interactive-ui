const assert = require("node:assert/strict");

// Run in the Korean Paseo web client with the moon-shop showcase in chat.
module.exports = async function checkMobileLayout(page) {
  const tab = name => page.getByRole("tab", { name, exact: true });
  async function settle() {
    await page.evaluate(() => new Promise(resolve => {
      const list = document.querySelector('[aria-label="매출"][role="tab"]');
      let previous, stable = 0;
      function frame() {
        const rect = list.getBoundingClientRect();
        const key = [rect.x, rect.y, rect.width, rect.height].join();
        stable = key === previous ? stable + 1 : 0;
        previous = key;
        if (stable >= 4) resolve();
        else requestAnimationFrame(frame);
      }
      frame();
    }));
  }
  const box = async locator => {
    const rect = await locator.boundingBox();
    assert.ok(rect && rect.x >= 0 && rect.x + rect.width <= page.viewportSize().width + 1);
    return rect;
  };
  const text = name => page.getByText(name, { exact: true }).filter({ visible: true });
  const steam = page.getByRole("checkbox", { name: "출시 플랫폼: Steam" });
  const sort = page.getByRole("button", { name: /정렬: 합계/ });
  for (const width of [320, 390, 1370]) {
    // A pointer left on a mobile cell can open a workspace hover card when the sidebar returns.
    await page.mouse.move(0, 0);
    await page.setViewportSize({ width, height: 980 });
    await tab("매출").click();
    await settle();
    const tabs = await Promise.all(["매출", "판매표", "일정", "출시안", "숫자 점검"].map(name => box(tab(name))));
    const lines = [...Map.groupBy(tabs, rect => rect.y).values()];
    assert.deepEqual(lines.map(line => line.length), width < 500 ? [3,2] : [5], JSON.stringify({width,tabs}));
    for (const line of lines) for (const [i,rect] of line.entries()) {
      if (i) assert.ok(rect.x >= line[i-1].x + line[i-1].width, "Tabs must not overlap");
    }
    const [total, pc, phone] = await Promise.all(["3,510만 원", "2,180만 원", "1,330만 원"].map(name => box(text(name))));
    assert.equal(pc.y, phone.y);
    if (width < 500) {
      assert.ok(total.y < pc.y);
      assert.ok([total, pc, phone].every(rect => rect.height < 40), "Keep the unit beside its amount");
    } else assert.equal(total.y, pc.y);

    await tab("일정").click();
    await settle();
    await box(text("출시 일정"));
    await box(page.getByRole("button", { name: /^2026-12-31(,|$)/ }));
    await tab("출시안").click();
    await settle();
    const platforms = await page.getByRole("checkbox", { name: /^출시 플랫폼:/ }).all();
    const tiles = await Promise.all(platforms.map(box));
    assert.equal(new Set(tiles.map(rect => rect.y)).size, width < 500 ? 2 : 1);
    if (width === 320) await steam.click();
    assert.ok(!await steam.isChecked());
    await tab("판매표").click();
    if (width === 320) {
      await sort.click();
      await sort.click();
    }
    await settle();
    const [month, amount, first] = await Promise.all(["12월", "970", "07월"].map(name => box(text(name))));
    assert.equal(month.y, amount.y, "Short rows should not reflow into cards");
    assert.ok(month.y < first.y, "Preserve descending order across resizes");
  }
};
