// Lets a USB gamepad act as the TV remote. Paused while a game app is in front.
var fs = require('fs'), cp = require('child_process');
var GAMES = /limelight|moonlight|retroarch|chiaki/i;
var UP = 103, DOWN = 108, LEFT = 105, RIGHT = 106, HOME = 125;
var PAUSE = 119, POWER = 116;
var APP = 'io.github.techconcert.gamepadremote'; // the settings app
var A = 304, B = 305, HOME_BUTTON = 316;
// What a button can do. Besides these: home, screen (off and on) and none.
var KEYS = {
  ok: 28, back: 412, settings: 139, inputs: 241, volup: 115, voldown: 114, mute: 113,
  play: 207, pause: PAUSE, rewind: 168, forward: 208, chup: 402, chdown: 403
};
// L1/R1 L2/R2 Start Home R3. The buttons file changes these, a line each: code job place.
var DEFAULTS = { 310: 'voldown', 311: 'volup', 312: 'rewind', 313: 'forward', 315: 'settings', 316: 'home', 318: 'screen' };
var jobs = {};
var REPEAT = [UP, DOWN, LEFT, RIGHT, 114, 115, 402, 403];
var pads = {}, held = {}, out = null, fg = '', fgAt = 0, asking = null, override = 0, homeTimer = null;
function now() { return Date.now(); }
function rd(f) { try { return String(fs.readFileSync(f)).trim(); } catch (e) { return ''; } }
// The ok-button file holds A or B: the button that is OK. The other one is Back.
function readButtons() {
  var okIsB = /^b/i.test(rd(__dirname + '/ok-button')), code;
  jobs = {};
  for (code in DEFAULTS) jobs[code] = DEFAULTS[code];
  rd(__dirname + '/buttons').split('\n').forEach(function (l) {
    var w = l.split(' ');
    if (/^\d+$/.test(w[0]) && (KEYS[w[1]] || /^(home|screen|none)$/.test(w[1]))) jobs[w[0]] = w[1];
  });
  jobs[A] = okIsB ? 'back' : 'ok';
  jobs[B] = okIsB ? 'ok' : 'back';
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
// In the settings app only moving, OK and Back work (nav), so that trying or
// choosing a button there never leaves the app or changes something.
function ifMenu(fn, nav) {
  var age = now() - fgAt;
  function go() { if (paused() || (fg === APP && !nav)) return; if (override > now()) override = now() + 8000; fn(); }
  if (age > 10000 || (fg === APP && !nav && age > 500) || (GAMES.test(fg) && age > 5000)) return ask(go);
  if (age > 2000) ask();
  go();
}

function press(id, code, isDown, nav) {
  if (off) return wake();
  if (listening) return heard('move');
  isDown[id] = 1;
  ifMenu(function () { if (isDown[id]) hold(id, code); else tap(code); }, nav);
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
function powerButton(v, n) {
  var p = powerPress;
  if (v === 1) {
    p = powerPress = { down: true, allowed: false, button: n };
    p.timer = setTimeout(function () { if (p.allowed) { powerPress = null; powerOff(); } }, 3000);
    ifMenu(function () { p.allowed = true; if (!p.down) screenOff(); });
  } else if (p && p.button === n) {
    clearTimeout(p.timer); powerPress = null; p.down = false;
    if (p.allowed) screenOff();
  }
}
// The settings app asks which button is pressed next (ctl listen). That press does nothing else.
var listening = false, listenTimer = null;
function listen() {
  clearTimeout(listenTimer);
  listening = fs.existsSync(__dirname + '/listen');
  if (listening) { releaseAll(); listenTimer = setTimeout(function () { listening = false; }, 15000); }
}
function heard(what) {
  listening = false; clearTimeout(listenTimer);
  try {
    fs.writeFileSync(__dirname + '/press.new', what + '\n');
    fs.renameSync(__dirname + '/press.new', __dirname + '/press');
    fs.unlinkSync(__dirname + '/listen');
  } catch (e) { log('listen: ' + e.message); }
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
    if (d) press(id, d < 0 ? neg : pos, isDown, true);
  }
  function event(t, n, v) {
    if (t === 1 && v === 1 && off) return wake(); // any button, and it does nothing else
    if (t === 1 && v === 1 && listening) return heard(n);
    if (t === 1 && v === 1) {
      var job = jobs[n], id = e + 'b' + n;
      if (n === HOME_BUTTON) { // whatever its job, holding it leaves a game
        clearTimeout(homeTimer);
        homeTimer = setTimeout(function () { homeTimer = null; if (GAMES.test(fg)) { override = now() + 8000; tap(HOME); } }, 2000);
      }
      if (job === 'screen') powerButton(1, n);
      else if (job === 'home') ifMenu(function () { clearTimeout(homeTimer); homeTimer = null; tap(HOME); });
      else if (KEYS[job]) press(id, KEYS[job], isDown, n === A || n === B);
      else unused(n);
    } else if (t === 1 && v === 0) {
      if (n === HOME_BUTTON) { clearTimeout(homeTimer); homeTimer = null; }
      powerButton(0, n);
      lift(e + 'b' + n, isDown);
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
process.on('SIGTERM', bye); process.on('SIGHUP', readButtons); // sent by ctl ok, set and reset
process.on('SIGUSR2', function () { listen(); ask(); }); // sent by ctl here and listen
log('started'); readButtons(); unmute(); ask(); scan(); setInterval(scan, 2000);
