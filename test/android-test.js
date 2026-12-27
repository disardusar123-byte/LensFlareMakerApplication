/* Installs the debug APK on a running emulator and uses the app the way a person would, offline. */
const { _android } = require('playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs');

const PKG = 'com.presidentfx.flareforge';
const OUT = 'test-results';
fs.mkdirSync(OUT, { recursive: true });
const adb = (...a) => execFileSync('adb', a, { maxBuffer: 1 << 28 });
const sh = (c) => adb('shell', c).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lines = [];
let failed = 0;
const check = (ok, name, detail = '') => {
  lines.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`.trim());
  console.log(lines[lines.length - 1]);
  if (!ok) failed++;
};
const report = () => console.log(`::${failed ? 'error' : 'notice'}::${lines.join('%0A')}`);
const resumed = () => sh('dumpsys activity activities | grep -E "ResumedActivity" | head -1');

/* Taps the first on-screen item whose text or description matches. */
function tapText(pattern) {
  sh('uiautomator dump /sdcard/ui.xml');
  const xml = sh('cat /sdcard/ui.xml');
  for (const node of xml.match(/<node [^>]*>/g) || []) {
    const label = (node.match(/ text="([^"]*)"/) || [])[1] || (node.match(/content-desc="([^"]*)"/) || [])[1] || '';
    const b = node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (b && pattern.test(label)) {
      sh(`input tap ${(+b[1] + +b[3]) >> 1} ${(+b[2] + +b[4]) >> 1}`);
      return true;
    }
  }
  return false;
}

async function main() {
  sh('cmd connectivity airplane-mode enable');
  sh('svc wifi disable');
  sh('svc data disable');
  // The emulator also has wired-style links that airplane mode leaves up, so take down every link but loopback.
  adb('root');
  adb('wait-for-device');
  sh("for i in $(ls /sys/class/net); do [ $i = lo ] || ip link set $i down; done");
  await sleep(8000);
  const network = sh('dumpsys connectivity | grep "Active default network" || true');
  const links = sh('ip -o link show up | cut -d: -f2 | tr -d " " | tr "\\n" " "');
  check(/none/.test(network), 'the emulator has no network', `${network}; links up: ${links}`);
  adb('install', '-r', 'out/debug.apk');
  const [device] = await _android.devices();
  device.setDefaultTimeout(180000);
  const errors = [];
  const open = async () => {
    sh(`am start -W -n ${PKG}/.MainActivity`);
    // Pick the webview of the process that is running now: after a restart the old one can still be listed.
    const socketName = `webview_devtools_remote_${sh(`pidof ${PKG}`)}`;
    const page = await (await device.webView({ socketName })).page();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.waitForFunction(() => window.FF && FF.app && document.querySelector('#view').width > 100, null, { timeout: 180000 });
    return page;
  };
  let page = await open();

  const info = await page.evaluate(() => ({
    webgl2: !!document.createElement('canvas').getContext('webgl2'),
    fatal: !document.getElementById('fatal').hidden,
    secure: window.isSecureContext,
    bridge: !!window.AndroidBridge,
    flares: FF.BUILTINS.length,
    online: navigator.onLine,
    webview: (navigator.userAgent.match(/Chrome\/[\d.]+/) || [''])[0],
  }));
  check(info.webgl2 && !info.fatal && info.bridge && info.secure, 'app starts offline and draws', JSON.stringify(info));
  const permissions = sh(`dumpsys package ${PKG}`);
  check(!/android\.permission\.INTERNET/.test(permissions), 'no internet permission');
  await sleep(6000);
  fs.writeFileSync(`${OUT}/app.png`, await device.screenshot());

  await page.evaluate(() => { FF.app.state.doc.anim.duration = 1; FF.app.state.doc.anim.fps = 10; });
  const exports = [
    ['png', '/sdcard/Pictures/FlareForge', 'png', (b) => b.slice(1, 4).toString() === 'PNG' && b.length > 20000],
    ['video', '/sdcard/Movies/FlareForge', '(mp4|webm)', (b) => b.length > 5000],
    ['ofp', '/sdcard/Download/FlareForge', 'ofp', (b) => b.slice(0, 3).toString() === 'OFP'],
    ['json', '/sdcard/Download/FlareForge', 'json', (b) => JSON.parse(b.toString()) && b.length > 500],
  ];
  for (const [kind, dir, ext, valid] of exports) {
    try {
      await page.click('#export');
      await page.selectOption('#modal select >> nth=0', kind);
      if (kind === 'png' || kind === 'video') await page.selectOption('#modal select >> nth=1', '720');
      await page.click('#modal button.primary');
      await page.waitForFunction(() => /Saved |failed/.test(document.querySelector('#modal').innerText), null, { timeout: 420000 });
      const message = await page.evaluate(() => document.querySelector('#modal').innerText.split('\n').find((l) => /Saved |failed/.test(l)));
      const name = sh(`ls ${dir}`).split('\n').find((n) => new RegExp(`\\.${ext}$`).test(n.trim()));
      let size = 0, good = false;
      if (name) {
        adb('pull', `${dir}/${name.trim()}`, `${OUT}/export-${kind}`);
        const bytes = fs.readFileSync(`${OUT}/export-${kind}`);
        size = bytes.length;
        good = valid(bytes);
      }
      check(good, `export ${kind}`, `${name ? name.trim() : 'no file'} ${size} bytes; "${message.slice(0, 90)}"`);
      await page.click('#modal button:has-text("Close")');
    } catch (e) {
      check(false, `export ${kind}`, e.message.split('\n')[0]);
      await page.evaluate(() => window.ffBack && window.ffBack());
    }
  }

  await page.click('#about');
  sh('input keyevent 4');
  await sleep(1500);
  check(await page.evaluate(() => document.getElementById('modal').hidden) && resumed().includes(PKG), 'Back closes a popup and stays in the app');

  await page.click('#save');
  await page.fill('#modal input', 'Kept preset');
  await page.click('#modal button.primary');
  await sleep(4000);
  sh(`am force-stop ${PKG}`);
  page = await open();
  await page.waitForFunction(() => FF.app.state.saved.some((r) => r.name === 'Kept preset'), null, { timeout: 30000 }).catch(() => {});
  check(await page.evaluate(() => FF.app.state.saved.some((r) => r.name === 'Kept preset')), 'saved preset is still there after restarting');

  const before = await page.evaluate(() => FF.app.state.saved.length);
  await page.click('#import');
  await sleep(4000);
  const picker = resumed();
  check(/documentsui/i.test(picker), 'Import opens the file picker', picker.slice(-70));
  // Choose the .ofp exported above. Driving the system picker is best effort.
  const ofp = /^Original Reference Flare.*\.ofp$/;
  const onScreen = () => {
    sh('uiautomator dump /sdcard/ui.xml');
    return [...sh('cat /sdcard/ui.xml').matchAll(/ (?:text|content-desc)="([^"]+)"/g)].map((m) => m[1]).slice(0, 30).join(' / ');
  };
  const firstScreen = onScreen();
  if (!tapText(ofp)) {
    if (tapText(/Show roots/)) await sleep(1500);
    if (tapText(/^Downloads?$/)) await sleep(2500);
    if (tapText(/^FlareForge$/)) await sleep(2500);
    tapText(ofp);
  }
  await sleep(2000);
  if (!resumed().includes(PKG)) tapText(/^(Open|Select)$/i);
  await sleep(5000);
  if (resumed().includes(PKG)) {
    const after = await page.evaluate(() => FF.app.state.saved.length);
    check(after > before, 'importing an .ofp file adds a preset', `${before} -> ${after}`);
  } else {
    lines.push('SKIPPED choosing a file in the picker (could not drive the system screen)');
    lines.push(`picker first showed: ${firstScreen}`);
    lines.push(`picker then showed: ${onScreen()}`);
    fs.writeFileSync(`${OUT}/picker.png`, await device.screenshot());
    sh('input keyevent 4');
  }

  check(errors.length === 0, 'no script errors', errors.slice(0, 3).join(' | '));
  await device.close();
}

main()
  .catch((e) => check(false, 'test run', `${e.message.split('\n').slice(0, 3).join(' ')} ${(e.stack.match(/android-test\.js:\d+/g) || []).join(' ')}`))
  .finally(() => { report(); process.exit(failed ? 1 : 0); });
