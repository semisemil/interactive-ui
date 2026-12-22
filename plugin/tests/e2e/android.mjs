import assert from "node:assert/strict";
import {accessSync, writeFileSync} from "node:fs";
import {join} from "node:path";
import {PNG} from "pngjs";
import {withEmulator} from "./emulator.mjs";
import {withHost} from "./host.mjs";

const answers = {TabCheck:"```openui-lang\nroot=Tabs(\"탭 테스트\",[\"첫 번째\",\"두 번째\"],[Text(\"첫 번째 내용입니다.\"),Text(\"두 번째 내용입니다.\")])\n```"};
// Leave room above the reply for the chat to scroll if it steals a vertical drag.
answers.MobileDrag = "Previous messages.\n\n".repeat(28) + [
  "```openui-lang", "$box=[2,4]", '$spans=[["a","말소리",0,7],["b","효과음",5,12]]',
  'Column([Track("녹음 편집",0,12,{step:1,unit:"초"},$spans),Grid("인쇄할 영역",$box,6,10,{window:[3,4],marks:[[3,5],[5,8]]})])',
  "```",
].join("\n");
const scenario = process.argv[2] ?? "TabCheck";
assert.ok(Object.hasOwn(answers, scenario), "Unknown Android scenario: " + scenario);
const labels = ["첫 번째", "두 번째"];
const id = name => node => node["resource-id"] === name;
const label = name => node => node["content-desc"] === name;

for (const key of ["ANDROID_HOME", "E2E_APK"]) {
  assert.ok(process.env[key], "Set " + key + " as described in plugin/tests/README.md");
  accessSync(process.env[key]);
}

function bounds(node) {
  const [left, top, right, bottom] = node.bounds.match(/\d+/g).map(Number);
  return {left, top, width:right-left, height:bottom-top};
}

// The accessibility tree can still report a selected label when Fabric paints nothing.
function checkInk(png, node) {
  const {left, top, width, height} = bounds(node);
  let min = 255, max = 0;
  for (let y=top; y<top+height; y++) {
    for (let x=left; x<left+width; x++) {
      const i = (y*png.width+x)*4;
      const light = (png.data[i] + 2*png.data[i+1] + png.data[i+2])/4;
      min = Math.min(min, light);
      max = Math.max(max, light);
    }
  }
  assert.ok(max-min > 70, "Missing visible ink: " + node.text + " (" + min + ".." + max + ")");
}

await withHost(answers, async host => {
  const workspace = host.chat(scenario);
  const row = "sidebar-workspace-row-" + host.server + ":" + workspace;
  await withEmulator(host, adb => {
    const shell = cmd => adb("shell", cmd).toString().trim();
    const screenshot = () => adb("exec-out", "screencap", "-p");
    let pid, xml = "", screen = [], step = "launch";
    function alive() {
      assert.equal(shell("pidof sh.paseo || true"), pid, step + ": Paseo exited or restarted");
    }
    function wait(description, ready) {
      step = description;
      const deadline = Date.now() + 20000;
      do {
        alive();
        xml = adb("exec-out", "uiautomator", "dump", "--compressed", "/dev/tty").toString().split("UI hierchary dumped")[0];
        alive();
        screen = [...xml.matchAll(/<node [^>]*>/g)].map(([element]) =>
          Object.fromEntries([...element.matchAll(/([\w-]+)=(["'])(.*?)\2/g)].map(([,k,,v]) => [k,v])));
        if (ready()) return;
      } while (Date.now() < deadline);
      throw Error("Android UI did not reach: " + description);
    }
    function tap(node, hold = false) {
      const {left, top, width, height} = bounds(node);
      const point = Math.floor(left + width/2) + " " + Math.floor(top + height/2);
      return hold ? "input swipe " + point + " " + point + " 80" : "input tap " + point;
    }
    function click(name) {
      wait(name, () => screen.some(id(name)));
      shell(tap(screen.find(id(name)), true));
    }
    function mobileDrag() {
      const find = name => screen.find(id("iui-" + name));
      const sidebar = () => screen.some(id("sidebar-project-workspace-list-scroll"));
      function swipe(description, x, y, dx, dy) {
        step = description;
        shell("input swipe " + [x,y,x+dx,y+dy].map(Math.round).join(" ") + " 550; sleep 0.55");
        wait(description, () => true); // Read the settled tree, not a transient edit behind a panel.
      }
      wait("scrollable chat", () => find("window") && !sidebar());
      const frame = bounds(find("window"));
      const header = bounds(find("window-bounds"));
      assert.match(find("window-bounds").text, /2–4/);
      swipe("move down two rows", frame.left+frame.width/2, frame.top+frame.height/2, 0, frame.height*2/3);
      const offset = bounds(find("window-bounds")).top - header.top;
      console.log("Android chat offset after drag:", offset);
      assert.equal(offset, 0, "Paseo scrolled instead of moving the frame");
      assert.match(find("window-bounds").text, /4–7\s+Rows 4–6/);

      // Scroll on the label instead, bringing the first recording into view.
      swipe("scroll outside frame", header.left+header.width/2, header.top+header.height/2, 0, 395);
      assert.ok(bounds(find("window-bounds")).top > header.top+200);
      const start = bounds(find("start-a"));
      swipe("trim from left", start.left+10, start.top+start.height/2, 510, 0);
      console.log("Android sidebar open after drag:", sidebar());
      assert.ok(!sidebar());
      assert.match(find("endpoints-a").text, /6–7/);
      const end = bounds(find("end-b"));
      swipe("trim from right", end.left+end.width-10, end.top+end.height/2, -477, 0);
      assert.match(find("endpoints-b").text, /5–6/);
      // The chat can stay mounted behind an open panel. Check the visible ink too.
      checkInk(PNG.sync.read(screenshot()), find("endpoints-b"));
      const title = bounds(find("window-bounds"));
      swipe("sidebar outside controls", start.left+10, title.top+title.height/2, 510, 0);
      assert.ok(sidebar(), "Paseo lost its sidebar gesture outside the controls");
      console.log("PASS MobileDrag: frame, both grips, outside chat scroll and sidebar");
    }
    function theme(name) {
      click("menu-button");
      click("sidebar-settings");
      wait("settings", () => screen.some(id("settings-sidebar")));
      const plugins = id("settings-host-section-plugins");
      if (!screen.some(plugins)) {
        shell("input swipe 800 2025 800 666 350");
        wait("settings-host-section-plugins", () => screen.some(plugins));
      }
      shell(tap(screen.find(plugins), true));
      click("plugin-row-interactive-ui");
      click("plugin-settings-tab-appearance");
      const radio = () => screen.find(n => n.checkable === "true" && n["content-desc"].startsWith(name+"."));
      wait("theme " + name, radio);
      shell(tap(radio()));
      // Check the selected theme and its back target in the same UI dump.
      const back = id("header-back-button");
      wait("apply " + name, () => radio()?.checked === "true" && screen.some(id("plugin-settings-tabs")) && screen.some(back));
      shell(tap(screen.find(back)));
      for (const view of ["plugin-installed-list", "settings-sidebar"]) {
        wait("leave " + view, () => screen.some(id(view)) && screen.some(back));
        shell(tap(screen.find(back)));
      }
      // The 0.21 phone sidebar replaced Close with navigation back to the workspace.
      wait("return to sidebar", () => screen.some(id(row)));
      shell(tap(screen.find(id("sidebar-close")) ?? screen.find(id(row)), true));
    }
    function selected(index, phase) {
      const chosen = labels[index], other = labels[1-index];
      wait(phase + ": " + chosen, () =>
        !screen.some(id("sidebar-close")) && screen.find(label(chosen))?.selected === "true" &&
        screen.find(label(other))?.selected === "false" && screen.some(n => n.text === chosen + " 내용입니다."));
      assert.ok(!screen.some(n => n.text === other + " 내용입니다."), "Both panels are visible");
      const png = screenshot();
      writeFileSync(join(host.results, "last-panel.png"), png);
      const image = PNG.sync.read(png);
      for (const text of [...labels, chosen + " 내용입니다."]) checkInk(image, screen.find(n => n.text === text));
      alive();
    }

    try {
      pid = shell("pidof sh.paseo || true");
      assert.match(pid, /^\d+$/, "Paseo did not stay running at launch");
      wait("welcome", () => screen.some(id("welcome-direct-connection")));
      console.log("Android API 35, Paseo", screen.find(n => /^v\d+\./.test(n.text))?.text, "PID", pid);
      shell(tap(screen.find(id("welcome-direct-connection"))));
      click("direct-host-input");
      const erase = "input keyevent KEYCODE_MOVE_END; input keyevent 67 67 67 67 67 67 67 67 67 67";
      shell(erase + "; input text 127.0.0.1; input keyevent KEYCODE_TAB; " + erase + "; input text " + host.port);
      wait("local endpoint", () => screen.find(id("direct-host-input"))?.text === "127.0.0.1" &&
        screen.find(id("direct-port-input"))?.text === String(host.port));
      shell(tap(screen.find(id("direct-host-submit"))));
      wait("plugin approval", () => screen.some(id("plugin-execution-approval-allow")));
      assert.ok(screen.find(id("plugin-execution-approval-host")).text.includes(host.server));
      assert.ok(screen.find(id("plugin-execution-approval-plugin")).text.includes("(interactive-ui)"));
      shell(tap(screen.find(id("plugin-execution-approval-allow"))));
      click("menu-button");
      click(row);
      if (scenario === "MobileDrag") return mobileDrag();
      selected(0, "initial reply");

      theme("XP");
      selected(0, "XP");
      shell(tap(screen.find(label(labels[1]))));
      selected(1, "XP second tab");
      const taps = labels.map(text => tap(screen.find(label(text))));
      shell(Array.from({length:23}, (_,i) => taps[i%2]).join("; "));
      selected(0, "XP rapid switches");
      shell(taps[1]);
      selected(1, "XP after rapid switches");
      console.log("PASS XP: second tab and 24 more taps");
      for (const name of ["Editorial","Glass","Fieldwork","Ledger","Paseo","Soft","Studio","Aurora","w99","XP"]) {
        theme(name);
        selected(1, name);
        const copies = screen.filter(label("Copy to work pane"));
        assert.equal(copies.length, 1, name + ": missing or duplicate copy button");
        const {width,height} = bounds(copies[0]);
        assert.ok(Math.min(width,height) >= Math.floor(44*420/160), name + ": small touch target");
        console.log("PASS", name, "preserved second tab, labels and copy target");
      }
      shell(tap(screen.find(label(labels[0]))));
      selected(0, "return to first");
      shell(tap(screen.find(label("Copy to work pane")), true));
      // The chat can stay mounted behind Explorer. Only count tabs inside the copied pane.
      const pane = () => {
        const start = screen.findIndex(n => n["resource-id"]?.startsWith("workspace-tab-plugin") &&
          n["content-desc"] === "탭 테스트" && n.selected === "true");
        return start < 0 ? [] : screen.slice(start+1);
      };
      wait("copy opens work pane", () => pane().some(n => n.text === "첫 번째 내용입니다."));
      shell(tap(pane().find(label(labels[1])), true));
      wait("second tab in copied pane", () => pane().find(label(labels[1]))?.selected === "true" &&
        pane().some(n => n.text === "두 번째 내용입니다."));
      assert.ok(!pane().some(n => n.text === "첫 번째 내용입니다."));
      checkInk(PNG.sync.read(screenshot()), pane().find(n => n.text === "두 번째 내용입니다."));
      console.log("PASS XP: opened copy and switched the pane to the second tab");
      const crashes = adb("logcat", "-b", "crash", "-d", "--pid=" + pid).toString();
      assert.equal(crashes.trim(), "");
      assert.doesNotMatch(shell("logcat -b events -d am_anr:I '*:S'"), /sh\.paseo/);
      alive();
      console.log("PASS: same process, no crash or ANR");
    } catch (error) {
      console.error("Android step:", step, error.message);
      // A lost adb connection can also break evidence collection. Keep the original failure.
      for (const [file, read] of [
        ["failure.txt", () => step + "\n" + error.stack],
        ["screen.xml", () => xml],
        ["screen.png", screenshot],
        ["logcat.txt", () => adb("logcat", "-b", "all", "-d", "-t", "3500")],
      ]) {
        try { writeFileSync(join(host.results, file), read()); }
        catch (capture) { console.error("Could not save", file, capture.message); }
      }
      throw error;
    }
  });
});
