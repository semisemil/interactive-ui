import {execFileSync, spawn} from "node:child_process";
import {once} from "node:events";
import {accessSync, closeSync, mkdirSync, openSync, writeFileSync} from "node:fs";
import {join, resolve} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {localPort} from "./host.mjs";

// Use a new AVD, emulator console and private adb server. Never select an attached phone.
export async function withEmulator({root, results, port}, run) {
  const sdk = resolve(process.env.ANDROID_HOME);
  const apk = resolve(process.env.E2E_APK);
  const exe = process.platform === "win32" ? ".exe" : "";
  const emulator = join(sdk, "emulator", "emulator" + exe);
  const bridge = join(sdk, "platform-tools", "adb" + exe);
  const system = "system-images/android-35/default/x86_64";
  for (const path of [apk, emulator, bridge, join(sdk, system, "system.img")]) accessSync(path);

  const consolePort = await localPort(5582);
  await localPort(consolePort + 1);
  const serial = "emulator-" + consolePort, adbPort = String(await localPort());
  const name = "InteractiveUI" + process.pid;
  const home = join(root, "android"), user = join(home, ".android"), avds = join(user, "avd");
  const avd = join(avds, name + ".avd");
  mkdirSync(avd, {recursive:true});
  writeFileSync(join(avds, name + ".ini"), "avd.ini.encoding=UTF-8\npath=" + avd + "\ntarget=android-35\n");
  writeFileSync(join(avd, "config.ini"), [
    "AvdId=" + name, "avd.ini.displayname=" + name, "abi.type=x86_64", "hw.cpu.arch=x86_64",
    "target=android-35", "tag.id=default", "image.sysdir.1=" + system + "/",
    "hw.cpu.ncore=4", "hw.ramSize=4096", "disk.dataPartition.size=6G", "vm.heapSize=512",
    "hw.lcd.width=1080", "hw.lcd.height=2340", "hw.lcd.density=420", "hw.keyboard=yes",
    "hw.gpu.enabled=yes", "hw.gpu.mode=host", "hw.camera.back=none", "hw.camera.front=none", "",
  ].join("\n"));
  const env = {
    ...process.env, ANDROID_HOME:sdk, ANDROID_SDK_ROOT:sdk, ANDROID_SDK_HOME:home,
    ANDROID_USER_HOME:user, ANDROID_EMULATOR_HOME:user, ANDROID_AVD_HOME:avds,
    HOME:home, USERPROFILE:home, LOCALAPPDATA:join(root,"local"), APPDATA:join(root,"roaming"),
    ANDROID_ADB_SERVER_PORT:adbPort, ADB_SERVER_SOCKET:"tcp:" + adbPort, ANDROID_SERIAL:serial,
  };
  const command = args => execFileSync(bridge, args, {
    env, windowsHide:true, stdio:"pipe", timeout:90000, maxBuffer:16*1024*1024,
  });
  const adb = (...args) => command(["-s", serial, ...args]);
  command(["--one-device", serial, "start-server"]);
  const log = openSync(join(results, "emulator.log"), "w");
  const child = spawn(emulator, [
    "-avd", name, "-port", String(consolePort), "-no-window", "-no-audio", "-no-boot-anim",
    "-no-snapshot", "-no-metrics", "-gpu", "host", "-accel", "on",
  ], {env, cwd:sdk, windowsHide:true, stdio:["ignore", log, log]});
  closeSync(log);
  let connected = false;
  try {
    await once(child, "spawn");
    adb("wait-for-device");
    if (adb("emu", "avd", "name").toString().split(/\s/)[0] !== name) throw Error("Unexpected emulator");
    connected = true;
    const deadline = Date.now() + 120000;
    while (adb("shell", "getprop", "sys.boot_completed").toString().trim() !== "1") {
      if (Date.now() > deadline) throw Error("Emulator did not boot");
      await delay(500);
    }
    adb("shell", "settings", "put", "system", "screen_off_timeout", "3600000");
    adb("reverse", "tcp:" + port, "tcp:" + port);
    adb("install", "-g", apk);
    adb("shell", "am", "start", "-W", "-n", "sh.paseo/.MainActivity");
    await run(adb);
  } finally {
    try {
      if (child.pid && child.exitCode === null && child.signalCode === null) {
        const stopped = once(child, "exit", {signal:AbortSignal.timeout(30000)});
        if (connected) adb("emu", "kill");
        else child.kill();
        await stopped;
      }
    } finally {
      command(["kill-server"]);
    }
  }
}
