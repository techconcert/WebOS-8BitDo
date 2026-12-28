// Lets a USB gamepad act as the TV remote. Paused while a game app is in front.
var fs = require('fs'), cp = require('child_process');
var GAMES = /limelight|moonlight|retroarch|chiaki/i;
var UP = 103, DOWN = 108, LEFT = 105, RIGHT = 106, HOME = 125;
var OK = 28, BACK = 412, PAUSE = 119, POWER = 116;
var POWER_BUTTON = 318; // R3, a click of the right stick
// L1/R1=volume L2/R2=rewind/forward Start=settings
var KEYS = { 310: 114, 311: 115, 312: 168, 313: 208, 315: 139 };
var REPEAT = [UP, DOWN, LEFT, RIGHT, 114, 115];
var pads = {}, held = {}, out = null, fg = '', fgAt = 0, asking = null, override = 0, homeTimer = null;
function now() { return Date.now(); }
function rd(f) { try { return String(fs.readFileSync(f)).trim(); } catch (e) { return ''; } }
// The ok-button file holds A or B: the button that is OK. The other one is Back.
function readOk() {
  var okIsB = /^b/i.test(rd(__dirname + '/ok-button'));
  KEYS[304] = okIsB ? BACK : OK; // button A
  KEYS[305] = okIsB ? OK : BACK; // button B
  log('OK is ' + (okIsB ? 'B' : 'A'));
}
function log(s) { console.log(new Date().toISOString() + ' ' + s); }
function events() { try { return fs.readdirSync('/sys/class/input').filter(function (e) { return /^event\d+$/.test(e); }); } catch (e) { return []; } }
function nameOf(e) { return rd('/sys/class/input/' + e + '/device/name'); }

function send(code, value) {
  function ev(t, c, v) { var b = new Buffer(16); b.fill(0); b.writeUInt16LE(t, 8); b.writeUInt16LE(c, 10); b.writeInt32LE(v, 12); return b; }
  try {
    if (out === null) {
      var e = events().filter(function (x) { return nameOf(x) === 'LGE RCU'; })[0];
      if (!e) return log('no LGE RCU input');
      out = fs.openSync('/dev/input/' + e, 'w');
    }
    fs.writeSync(out, ev(1, code, value), 0, 16, null);
    fs.writeSync(out, ev(0, 0, 0), 0, 16, null);
  } catch (err) { log('send: ' + err.message); try { fs.closeSync(out); } catch (e2) {} out = null; }
}
function release(id) { var h = held[id]; if (!h) return; delete held[id]; clearTimeout(h.t); send(h.code, 0); }
function releaseAll() { Object.keys(held).forEach(release); }
function hold(id, code) {
  release(id);
  var h = held[id] = { code: code };
  send(code, 1);
  if (REPEAT.indexOf(code) >= 0) h.t = setTimeout(function again() { send(code, 2); h.t = setTimeout(again, 110); }, 420);
}
function tap(code) { send(code, 1); setTimeout(function () { send(code, 0); }, 100); }

function ask(cb) {
  if (asking) { if (cb) asking.push(cb); return; }
  asking = cb ? [cb] : [];
  cp.execFile('/usr/bin/luna-send', ['-n', '1', 'luna://com.webos.applicationManager/getForegroundAppInfo', '{}'], { timeout: 3000 }, function (err, so) {
    var m = /"appId"\s*:\s*"([^"]*)"/.exec(String(so)), q = asking;
    if (m) { if (m[1] !== fg) log('app: ' + m[1]); fg = m[1]; } else log('app unknown: ' + (err ? err.message : so));
    fgAt = now(); asking = null;
    if (GAMES.test(fg) && now() > override) releaseAll();
    q.forEach(function (f) { f(); });
  });
}
function paused() { return GAMES.test(fg) && now() > override; }
// Runs fn if no game is in front, looking again when the last answer is old.
function ifMenu(fn) {
  var age = now() - fgAt;
  function go() { if (paused()) return; if (override > now()) override = now() + 8000; fn(); }
  if (age > 10000 || (GAMES.test(fg) && age > 5000)) return ask(go);
  if (age > 2000) ask();
  go();
}

function press(id, code, isDown) {
  if (off) return wake();
  isDown[id] = 1;
  ifMenu(function () { if (isDown[id]) hold(id, code); else tap(code); });
}
function lift(id, isDown) { delete isDown[id]; release(id); }

function luna(uri, params, cb) {
  cp.execFile('/usr/bin/luna-send', ['-n', '1', 'luna://com.webos.' + uri, JSON.stringify(params)], { timeout: 3000 }, function (err, so) {
    var r = null;
    try { r = JSON.parse(String(so)); } catch (e) {}
    if (cb) cb(r || {});
  });
}

// "Off" is the screen off and the sound muted. In real standby the TV sleeps,
// this helper with it, so a gamepad could never turn it back on.
var off = false, turning = false, watching = null, powerPress = null;
var MUTED = __dirname + '/muted'; // exists while the sound is off because of this helper
function unmute() {
  if (!fs.existsSync(MUTED)) return;
  luna('audio/setMuted', { muted: false }, function (r) {
    if (r.returnValue) { try { fs.unlinkSync(MUTED); } catch (e) {} } else log('could not unmute');
  });
}
function wake() {
  log('screen on');
  off = false; clearTimeout(watching);
  luna('service.tvpower/power/turnOnScreen', {});
  unmute();
}
// Something else can turn the screen on, such as another remote: the sound comes back then too.
function watch(ms, again) {
  clearTimeout(watching);
  watching = setTimeout(function () {
    luna('service.tvpower/power/getPowerState', {}, function (r) {
      if (!off) return;
      if (!r.state || r.state === 'Screen Off') return watch(3000);
      if (again && r.state === 'Active') { // it did not hold: once more
        luna('service.tvpower/power/turnOffScreen', {});
        return watch(1000);
      }
      log('screen on by something else: ' + r.state);
      off = false; unmute();
    });
  }, ms);
}
function screenOff(tries) {
  if (turning && !tries) return;
  turning = true;
  luna('service.tvpower/power/getPowerState', {}, function (r) {
    if (r.state === 'Screen Off') { turning = false; return wake(); }
    if (r.state === 'Screen Saver' && (tries || 0) < 3) { // the screen does not stay off from there
      luna('service.tvpower/power/turnOnScreen', {});
      return setTimeout(function () { screenOff((tries || 0) + 1); }, 1000);
    }
    tap(PAUSE);
    luna('audio/getVolume', {}, function (v) {
      if (v.muted === false) {
        try { fs.writeFileSync(MUTED, ''); } catch (e) {}
        luna('audio/setMuted', { muted: true });
      }
      // After the pause key is let go, as any key turns the screen on.
      setTimeout(function () {
        luna('service.tvpower/power/turnOffScreen', {}, function (r2) {
          turning = false;
          if (!r2.returnValue) { log('could not turn the screen off'); return unmute(); }
          log('screen off'); off = true; watch(1000, true);
        });
      }, 400);
    });
  });
}
function powerOff() {
  log('TV off');
  luna('service.tvpower/power/powerOff', { reason: 'remoteKey' }, function (r) { if (!r.returnValue) tap(POWER); });
}
// Acts when let go, so that letting go does not turn the screen back on. Held for 3 seconds: the TV really off.
function powerButton(v) {
  var p = powerPress;
  if (v === 1) {
    p = powerPress = { down: true, allowed: false };
    p.timer = setTimeout(function () { if (p.allowed) { powerPress = null; powerOff(); } }, 3000);
    ifMenu(function () { p.allowed = true; if (!p.down) screenOff(); });
  } else if (v === 0 && p) {
    clearTimeout(p.timer); powerPress = null; p.down = false;
    if (p.allowed) screenOff();
  }
}
var told = {};
function unused(n) { if (!told[n]) { told[n] = 1; log('button ' + n + ' is not used'); } }

function open(e, name) {
  var rest = new Buffer(0), isDown = {}, dir = {}, wide = false;
  var c = cp.spawn('cat', ['/dev/input/' + e]);
  pads[e] = c;
  log('pad: ' + e + ' ' + name);
  if (!off) luna('notification/createToast', { sourceId: 'com.webos.app.home', message: 'Gamepad remote ready' });
  function axis(n, d, neg, pos) {
    if (dir[n] === d) return;
    var id = e + 'a' + n;
    if (dir[n]) lift(id, isDown);
    dir[n] = d;
    if (d) press(id, d < 0 ? neg : pos, isDown);
  }
  function event(t, n, v) {
    if (t === 1 && v === 1 && off) return wake(); // any button, and it does nothing else
    if (t === 1 && n === POWER_BUTTON) {
      powerButton(v);
    } else if (t === 1 && n === 316) {
      if (v === 1) {
        clearTimeout(homeTimer);
        homeTimer = setTimeout(function () { homeTimer = null; if (GAMES.test(fg)) { override = now() + 8000; tap(HOME); } }, 2000);
        ifMenu(function () { clearTimeout(homeTimer); homeTimer = null; tap(HOME); });
      } else if (v === 0) { clearTimeout(homeTimer); homeTimer = null; }
    } else if (t === 1 && KEYS[n]) {
      if (v === 1) press(e + 'b' + n, KEYS[n], isDown); else if (v === 0) lift(e + 'b' + n, isDown);
    } else if (t === 1 && v === 1) {
      unused(n);
    } else if (t === 3 && (n === 16 || n === 17)) {
      axis(n, v < 0 ? -1 : v > 0 ? 1 : 0, n === 16 ? LEFT : UP, n === 16 ? RIGHT : DOWN);
    } else if (t === 3 && (n === 0 || n === 1)) {
      if (v < 0 || v > 255) wide = true;
      var x = wide ? v / 32768 : (v - 128) / 128;
      axis(n, x < -0.7 ? -1 : x > 0.7 ? 1 : (Math.abs(x) < 0.5 ? 0 : dir[n] || 0), n === 0 ? LEFT : UP, n === 0 ? RIGHT : DOWN);
    }
  }
  c.stdout.on('data', function (b) {
    b = Buffer.concat([rest, b]);
    for (var i = 0; i + 16 <= b.length; i += 16) event(b.readUInt16LE(i + 8), b.readUInt16LE(i + 10), b.readInt32LE(i + 12));
    rest = b.slice(i);
  });
  c.on('error', function () {});
  c.on('close', function () { delete pads[e]; clearTimeout(homeTimer); homeTimer = null; if (powerPress) { clearTimeout(powerPress.timer); powerPress = null; } releaseAll(); log('pad gone: ' + e); });
}
function isPad(e) { // has button 304 (A), and is not one of LG's own
  if (/LGE/.test(nameOf(e))) return false;
  var w = rd('/sys/class/input/' + e + '/device/capabilities/key').split(/\s+/).reverse();
  return ((parseInt(w[9] || '0', 16) >>> 16) & 1) === 1;
}
function scan() { events().forEach(function (e) { if (!pads[e] && isPad(e)) open(e, nameOf(e)); }); }
// Installed by the TV app: removes itself once that app has been gone for 5
// minutes, which an update of the app never takes.
var appDir = rd(__dirname + '/app-dir'), missing = 0;
function checkApp() {
  missing = fs.existsSync(appDir) ? 0 : missing + 1;
  if (missing < 5) return;
  log('app uninstalled, removing');
  cp.spawn('/bin/sh', [__dirname + '/ctl', 'remove'], { detached: true, stdio: 'ignore' }).unref();
}
if (appDir) setInterval(checkApp, 60000);
function bye() {
  // On their own, as this process ends before they answer.
  function last(uri, params) { cp.spawn('/usr/bin/luna-send', ['-n', '1', 'luna://com.webos.' + uri, params], { detached: true, stdio: 'ignore' }).unref(); }
  if (off) last('service.tvpower/power/turnOnScreen', '{}');
  if (fs.existsSync(MUTED)) { last('audio/setMuted', '{"muted":false}'); try { fs.unlinkSync(MUTED); } catch (e) {} }
  releaseAll(); Object.keys(pads).forEach(function (e) { pads[e].kill('SIGKILL'); }); process.exit(0);
}
process.on('SIGTERM', bye); process.on('SIGHUP', readOk); // sent by ctl ok
log('started'); readOk(); unmute(); ask(); scan(); setInterval(scan, 2000);
