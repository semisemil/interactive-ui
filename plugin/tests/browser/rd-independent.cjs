const assert = require("node:assert/strict");

// One Korean chat fixture per case.
// ui supplies Playwright locators for the *painted* parts, not player/model state.
// Coordinates in the fixture contract are the user's beat, day, person or position.
const button = (page, name) => page.getByRole("button", {name, exact:true});
const visibleText = (page, name) => page.getByText(name, {exact:true}).filter({visible:true});
const near = (actual, expected, context, tolerance=2) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, context + ": " + actual + " ≠ " + expected);

async function box(locator) {
  await locator.waitFor();
  const bounds = await locator.boundingBox();
  assert.ok(bounds && bounds.width > 0 && bounds.height > 0, "Missing visible mark: " + locator);
  assert.ok(await locator.evaluate(el => el.checkVisibility({opacityProperty:true, visibilityProperty:true})),
    "Transparent mark: " + locator);
  return {...bounds, cx:bounds.x + bounds.width/2, cy:bounds.y + bounds.height/2};
}

async function reading(locator, expected) {
  await locator.waitFor();
  const value = await locator.innerText();
  // A readout is one displayed value (optionally with its label and unit), not a history.
  const parts = value.match(/-?\d+(?:\.\d+)?/g) || [];
  assert.deepEqual(parts.map(Number), [expected], String(locator) + ": " + value);
  assert.ok(await locator.evaluate(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const rects = [...range.getClientRects()].filter(rect => rect.width && rect.height);
    return rects.length && Math.max(...rects.map(r=>r.top)) < Math.min(...rects.map(r=>r.bottom));
  }), "Keep the value and unit together: " + value);
}

async function step(page, from, to) {
  const slider = page.getByRole("slider", {name:"단계", exact:true});
  const at = n => slider.and(page.locator('[aria-valuenow="' + (n+1) + '"]')).waitFor();
  await at(from);
  const change = Math.sign(to - from);
  for (let i=from; i!==to; i+=change) {
    await button(page, change>0 ? "다음" : "이전").click();
    await at(i + change);
  }
}

exports.Cinema = async (page, ui) => {
  const docs = [["잔물결",54],["모래성",71]], films = [["반딧불",82],["소풍",65]];
  for (const [genre, included, excluded] of [["다큐",docs,films],["극영화",films,docs],["다큐",docs,films]]) {
    await ui.filter(genre);
    for (const [title, minutes] of included) {
      const item = ui.item(title);
      await item.waitFor();
      const text = await item.innerText();
      assert.ok(text.includes(title), text);
      // A count or two unrelated columns of values must not pass for paired listings.
      assert.deepEqual(text.match(/\d+\s*분/g)?.map(s=>parseInt(s,10)), [minutes], text);
    }
    for (const [title] of excluded) await ui.item(title).waitFor({state:"hidden"});
  }
};

exports.Shelf = async (page, ui) => {
  const want = "읽고 싶은 책", reading = "읽는 중", done = "다 읽음";
  const groups = async (snow, wave) => {
    for (const [name, status] of [["설원",snow],["저녁별",want],["물결",wave],["나무",done]]) {
      const card = ui.card(name, status);
      await card.waitFor();
      assert.equal(await ui.card(name).count(), 1, "Moved, not duplicated: " + name);
      const a = await box(card), b = await box(ui.group(status));
      assert.ok(a.cx >= b.x && a.cx <= b.x+b.width && a.cy >= b.y && a.cy <= b.y+b.height,
        name + " must be in " + status + ", not just announce its name");
    }
  };
  await groups(want, reading);
  await ui.move("설원", reading);
  await groups(reading, reading);
  await ui.move("물결", done);
  await groups(reading, done);
  await ui.move("설원", want);
  await groups(want, done);
};

exports.Dialect = async page => {
  const option = name => button(page,name);
  const check = button(page,"정답 확인");
  const hint = "색깔을 뜻하는 미로 시작하고, 수를 뜻하는 네로 끝나요.";
  const choices = [
    ["미네루","사물과 수가 바뀌었어요. 달이 둘보다 먼저예요."],
    ["네미루","수가 앞으로 왔어요. 둘을 맨 뒤로 옮겨 보세요."],
    ["미루네","파란 → 달 → 둘, 순서가 맞아요."],
  ];
  for (const [name, feedback] of choices) {
    await check.waitFor();
    await check.click();
    await visibleText(page,"먼저 답을 선택하세요.").waitFor();
    for (const value of [hint,"정답",...choices.map(x=>x[1])])
      assert.equal(await visibleText(page,value).count(),0,"Premature or stale: " + value);
    if (name === "미네루") {
      await button(page,"힌트").click();
      await visibleText(page,hint).waitFor();
    }
    await option(name).click();
    assert.equal(await visibleText(page,feedback).count(),0);
    await check.click();
    await visibleText(page,feedback).waitFor();
    if (name !== "미루네") {
      assert.equal(await visibleText(page,"정답").count(),0);
      await button(page,"다시 풀기").click();
    } else await visibleText(page,"정답").waitFor();
  }
};

exports.Rhythm = async (page, ui) => {
  for (const gap of [4,5]) {
    if (gap===5) await ui.change();
    const end = 3*gap;
    await step(page,0,0);
    const first = await box(ui.event("왼손",0)), last = await box(ui.event("왼손",end));
    const dx = (last.cx-first.cx)/end;
    assert.ok(dx>2, "Each beat must be distinguishable");
    for (const [hand,interval] of [["왼손",3],["오른손",gap]]) {
      const start = await box(ui.event(hand,0));
      if (hand==="오른손") assert.ok(Math.abs(start.cy-first.cy)>first.height/2,"Separate hand lanes");
      for (let i=0; i<=end; i++) {
        const strike = ui.event(hand,i);
        if (i%interval) assert.equal(await strike.count(),0,hand+" false strike at "+i);
        else {
          const mark = await box(strike);
          near(mark.cx,first.cx+i*dx,hand+" beat "+i);
          near(mark.cy,start.cy,hand+" changed lanes");
        }
      }
    }
    for (let i=0; i<=end; i++) {
      if (i) await step(page,i-1,i);
      near((await box(ui.cursor())).cx,first.cx+i*dx,"Current beat "+i);
    }
    assert.ok(await button(page,"다음").isDisabled(),"Stop at first reunion");
    await step(page,end,end-1);
    near((await box(ui.cursor())).cx,last.cx-dx,"Rewind off the reunion");
  }
};

exports.Mirror = async (page, ui) => {
  const positions = [2,5,8,5,2,1,4,7,6,3,0];
  const left = await box(ui.tick(0)), right = await box(ui.tick(8));
  const dx = (right.cx-left.cx)/8;
  assert.ok(dx>2);
  for (let i=1; i<8; i++) near((await box(ui.tick(i))).cx,left.cx+i*dx,"Missing or uneven tick "+i);
  let previous = 0;
  for (const i of [...positions.keys(),9,8,7]) {
    await step(page,previous,i);
    near((await box(ui.ball())).cx,left.cx+positions[i]*dx,"Ball at step "+i);
    // The same position (5) is approached from opposite sides; a directionless dot fails.
    if (i===1 || i===3) await ui.direction(i===1 ? "right" : "left").waitFor();
    if (i) near((await box(ui.previous())).cx,left.cx+positions[i-1]*dx,"Prior frame at "+i);
    previous=i;
  }
};

exports.Deuce = async (page, ui) => {
  const scores = [[10,10],[11,10],[11,11],[11,12],[12,12],[13,12],[14,12]];
  const events = ["봄","겨울","겨울","봄","봄","봄"];
  let previous=0;
  for (const i of [0,1,2,3,4,5,6,5,4,3,2]) {
    await step(page,previous,i);
    const [a,b] = scores[i];
    await reading(ui.score("봄"),a);
    await reading(ui.score("겨울"),b);
    await ui.status(["동점","봄 리드","동점","겨울 리드","동점","봄 리드","봄 승리"][i]).waitFor();
    if (i) {
      const event = await box(ui.event(events[i-1],i));
      near((await box(ui.cursor())).cx,event.cx,"Point winner at "+i);
    }
    previous=i;
  }
};

exports.Mosaic = async (page, ui) => {
  const counts = [[1,0],[1,1],[2,1],[3,2],[5,3],[8,5],[13,8],[21,13],[34,21]];
  for (const scale of [1,2]) {
    if (scale===2) await ui.change();
    let previous=0;
    for (const i of [...counts.keys(),7]) {
      await step(page,previous,i);
      const [a,b] = counts[i].map(n=>n*scale);
      for (const [kind,n] of [["A",a],["B",b]]) {
        await reading(ui.count(kind),n);
        const tiles = ui.tiles(kind).filter({visible:true});
        assert.equal(await tiles.count(),n,"Individual "+kind+" tiles at "+i);
        if (n>1) {
          const x=await box(tiles.first()), y=await box(tiles.last());
          assert.ok(Math.abs(x.cx-y.cx)>=x.width-1 || Math.abs(x.cy-y.cy)>=x.height-1,
            "Tile marks must not be stacked over each other");
        }
      }
      await reading(ui.total(),a+b);
      previous=i;
    }
  }
};

exports.Island = async (page, ui) => {
  const clear = [100,80,72,68.8,67.52,67.01,66.8,66.72];
  const cloudy = [0,40,56,62.4,64.96,65.98,66.39,66.56];
  for (const start of ["맑음","흐림"]) {
    if (start==="흐림") await ui.change();
    await step(page,0,0);
    const high = await box(ui.point("맑음",0)), low = await box(ui.point("흐림",0));
    assert.ok(high.cy < low.cy);
    let previous=0;
    for (const day of [0,1,2,3,4,5,6,7,6,5]) {
      await step(page,previous,day);
      await reading(ui.selected(),(start==="맑음" ? clear : cloudy)[day]);
      const cursor = await box(ui.cursor());
      for (const [name, values] of [["맑음",clear],["흐림",cloudy]]) {
        const point = await box(ui.point(name,day));
        near(point.cx,cursor.cx,"Both paths must follow day "+day);
        near(point.cy,low.cy - (low.cy-high.cy)*values[day]/100,name+" day "+day);
        if (day) assert.ok((await box(ui.point(name,day-1))).cx < point.cx,"Keep earlier days visible");
      }
      previous=day;
    }
  }
};

exports.Birthday = async (page, ui) => {
  let previous=1;
  for (const [n,p] of [[1,0],[2,0.27],[21,44.37],[22,47.57],[23,50.73],[24,53.83],[23,50.73],[22,47.57]]) {
    await step(page,previous-1,n-1);
    await reading(ui.people(),n);
    await reading(ui.probability(),p);
    const dot = await box(ui.point(n)), threshold = await box(ui.threshold());
    near((await box(ui.cursor())).cx,dot.cx,"Current group size "+n);
    assert.ok(n<23 ? dot.cy>threshold.cy : dot.cy<threshold.cy,"Cross 50% at 23, not "+n);
    if (n===23) assert.ok((await box(ui.point(22))).cx < dot.cx,"Compare adjacent groups on the curve");
    previous=n;
  }
};

exports.Bisection = async (page, ui) => {
  const endpoints = [
    [[1,2],[1,1.5],[1.25,1.5],[1.375,1.5],[1.375,1.4375],[1.40625,1.4375],[1.40625,1.421875]],
    [[1,2],[1.5,2],[1.5,1.75],[1.625,1.75],[1.6875,1.75],[1.71875,1.75],[1.71875,1.734375]],
  ];
  for (const [target, sequence] of endpoints.entries()) {
    if (target===1) await ui.change();
    await step(page,0,0);
    const a = await box(ui.tick(1)), b = await box(ui.tick(2));
    assert.ok(b.cx>a.cx);
    const x = v => a.cx + (v-1)*(b.cx-a.cx);
    let previous=0;
    // Both targets have the same widths. A progress bar cannot distinguish the intervals.
    for (const i of [0,1,2,3,4,5,6,5,4,3,2,1,0]) {
      await step(page,previous,i);
      const [lo,hi] = sequence[i];
      await reading(ui.lower(),lo);
      await reading(ui.upper(),hi);
      const span = await box(ui.span());
      near(span.x,x(lo),"Fixed-axis lower endpoint "+lo);
      near(span.x+span.width,x(hi),"Fixed-axis upper endpoint "+hi);
      previous=i;
    }
  }
};

// Retained direct-edit scenarios also work against the independent preview in
// fresh/showcase.md. Cell and line numbers are one-based.
exports.Pixel = async (page, ui) => {
  const {cell} = ui;
  const first = await box(cell(1,1)), last = await box(cell(7,7));
  const dx = (last.cx-first.cx)/6, dy = (last.cy-first.cy)/6;
  assert.ok(dx>=first.width-1 && dy>=first.height-1);
  const cells = ui.cells();
  const grid = await cells.evaluateAll(nodes=>nodes.map(el=>{
    const r=el.getBoundingClientRect();
    return [r.x+r.width/2,r.y+r.height/2];
  }));
  assert.equal(grid.length,49);
  for (const [i,[x,y]] of grid.entries()) {
    near(x, grid[0][0] + (i%7)*dx,"Column of cell "+i);
    near(y, grid[0][1] + Math.floor(i/7)*dy,"Row of cell "+i);
  }
  const check = async (...expected) => {
    const actual = await cells.evaluateAll(nodes=>nodes.map(el=>el.getAttribute("aria-pressed")));
    assert.deepEqual(actual,grid.map((_,i)=>String(expected.includes(i))));
  };
  await check();
  const opposite = cell(2,7);
  const blank = await opposite.screenshot();
  await cell(2,1).click();
  await check(7,13);
  assert.notDeepEqual(await opposite.screenshot(),blank,"Mirror must be painted, not only announced");
  await cell(2,1).click();
  await check();
  await cell(1,4).click();
  await check(3);
  await cell(5,6).click();
  await check(3,29,33);
  await page.setViewportSize({width:390,height:1000});
  await cell(5,2).click();
  await check(3);
  await cell(1,4).click();
  await check();
  await cell(4,2).click();
  await check(22,26);
  await ui.clear().click();
  await check();
};

exports.Caption = async (page, ui) => {
  const editor = ui.editor();
  await editor.waitFor();
  const counts = async expected => {
    const lines = await ui.lines().allInnerTexts();
    assert.equal(lines.length,expected.length,"One count per line, including empty lines");
    for (const [i,n] of expected.entries()) {
      assert.match(lines[i],new RegExp("(?:^|[^0-9])"+n+"\\s*자"));
      assert.equal(lines[i].includes("초과"),n>8,lines[i]);
    }
  };
  assert.equal(await editor.inputValue(),"밤 기차\n별빛 아래 걷는 길");
  await counts([4,10]);
  await editor.fill("별빛 아래 걷기\n별빛 아래 걷기!\n");
  await counts([8,9,0]);
  await page.setViewportSize({width:390,height:1000});
  await editor.waitFor();
  assert.equal(await editor.inputValue(),"별빛 아래 걷기\n별빛 아래 걷기!\n");
  // Count characters, not UTF-16 storage units. An internal space counts too.
  await editor.fill("🌒 달빛 아래서만\n\n하나 둘 셋 넷");
  await counts([9,0,8]);
  await editor.fill("🌒 달빛 아래서");
  await counts([8]);
};
