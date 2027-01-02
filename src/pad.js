// Lets a USB gamepad act as the TV remote. Paused while a game app is in front.
var fs = require('fs'), cp = require('child_process'), net = require('net');
var GAMES = /limelight|moonlight|retroarch|chiaki/i;
var UP = 103, DOWN = 108, LEFT = 105, RIGHT = 106, HOME = 125;
var PAUSE = 119, POWER = 116;
var APP = 'io.github.techconcert.gamepadremote'; // the settings app
var A = 304, B = 305, HOME_BUTTON = 316;
// What a button can do. Besides these: home, screen (off and on), mode (TV or game) and none.
var KEYS = {
  ok: 28, back: 412, settings: 139, inputs: 241, volup: 115, voldown: 114, mute: 113,
  play: 207, pause: PAUSE, rewind: 168, forward: 208, chup: 402, chdown: 403
};
// L1/R1 L2/R2 Start Home R3. The buttons file changes these, a line each: code job place.
var DEFAULTS = { 310: 'voldown', 311: 'volup', 312: 'rewind', 313: 'forward', 315: 'settings', 316: 'home', 318: 'screen' };
var STICKS = { left: 'arrows', right: 'pointer' }; // or none; in the buttons file too
var jobs = {}, inGames = {}; // inGames: L4 and R4, if they do volume or mute, as games don't use them
var REPEAT = [UP, DOWN, LEFT, RIGHT, 114, 115, 402, 403];
var pads = {}, held = {}, out = null, fg = '', fgAt = 0, asking = null, override = 0, overrideEnd = 0, homeTimer = null;
function now() { return Date.now(); }
function rd(f) { try { return String(fs.readFileSync(f)).trim(); } catch (e) { return ''; } }
// The ok-button file holds A or B: the button that is OK. The other one is Back.
function readButtons() {
  var okIsB = /^b/i.test(rd(__dirname + '/ok-button')), code;
  jobs = { left: STICKS.left, right: STICKS.right };
  for (code in DEFAULTS) jobs[code] = DEFAULTS[code];
  rd(__dirname + '/buttons').split('\n').forEach(function (l) {
    var w = l.split(' ');
    if (STICKS[w[0]] && /^(arrows|pointer|none)$/.test(w[1])) jobs[w[0]] = w[1];
    if (/^\d+$/.test(w[0]) && (KEYS[w[1]] || /^(home|screen|mode|none)$/.test(w[1]))) jobs[w[0]] = w[1];
  });
  jobs[A] = okIsB ? 'back' : 'ok';
  jobs[B] = okIsB ? 'ok' : 'back';
  inGames = {};
  rd(__dirname + '/buttons').split('\n').forEach(function (l) {
    var w = l.split(' ');
    if (/^[lr]4$/.test(w[2]) && /^(volup|voldown|mute)$/.test(w[1])) inGames[w[0]] = true;
  });
  log('OK is ' + (okIsB ? 'B' : 'A'));
}
function log(s) { console.log(new Date().toISOString() + ' ' + s); }
// What the log says about apps and modes, kept when the TV restarts (ctl history).
var HISTORY = __dirname + '/history', noted = 1e9;
function note(s) {
  log(s);
  try {
    if (noted > 600) { // the newest 300 stay
      var old = rd(HISTORY).split('\n').slice(-300);
      fs.writeFileSync(HISTORY, old.join('\n') + '\n'); noted = old.length;
    }
    fs.appendFileSync(HISTORY, new Date().toISOString() + ' ' + s + '\n'); noted++;
  } catch (e) {}
}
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
function hold(id, code, inGame) {
  release(id);
  var h = held[id] = { code: code, inGame: inGame };
  send(code, 1); if (!inGame) lookSoon();
  if (REPEAT.indexOf(code) >= 0) h.t = setTimeout(function again() { send(code, 2); h.t = setTimeout(again, 110); }, 420);
}
function tap(code) { lookSoon(); send(code, 1); setTimeout(function () { send(code, 0); }, 100); }

function ask(cb) {
  if (asking) { if (cb) asking.push(cb); return; }
  asking = cb ? [cb] : [];
  cp.execFile('/usr/bin/luna-send', ['-n', '1', 'luna://com.webos.applicationManager/getForegroundAppInfo', '{}'], { timeout: 3000 }, function (err, so) {
    // Without a name it is the same app as before: a game isn't over because webOS is unsure.
    var m = /"appId"\s*:\s*"([^"]+)"/.exec(String(so)), q = asking;
    if (m) appIs(m[1]); else note('app unknown: ' + (err ? err.message : so));
    fgAt = now(); asking = null;
    if (paused()) Object.keys(held).forEach(function (id) { if (!held[id].inGame) release(id); });
    holdPads();
    q.forEach(function (f) { f(); });
  });
}
function appIs(id) {
  if (id === fg) return;
  var wasGame = gaming();
  note('app: ' + id);
  fg = id;
  if (mode) { mode = ''; note('mode: by app again'); }
  sayMode();
  if (wasGame && !gaming()) luna('applicationManager/running', {}, function (r) {
    note('still running: ' + (r.running || []).map(function (a) { return a.id; }).join(' '));
  });
}
// A game has the pad when one is in front, unless the mode button says otherwise
// (tv or game). That lasts until another app comes to the front.
var mode = '', modeAt = 0, toasted = null;
function gaming() { return mode ? mode === 'game' : GAMES.test(fg); }
function setMode(to) {
  mode = to; override = 0;
  note('mode: ' + to + ', in ' + fg);
  releaseAll(); holdPads(); sayMode();
}
// OK or Back in the home bar closes it, so the game has the pad again. Waiting
// for 8 seconds without a press would never happen while someone plays.
function barDone() {
  if (gaming() && override > now()) setTimeout(function () { if (override > now()) { override = 0; holdPads(); } }, 500);
}
function sayMode() { // only when it has changed
  if (toasted !== null && toasted !== gaming() && !off && Object.keys(pads).length) toast(gaming() ? 'Gamepad Moonlight mode on' : 'Gamepad TV mode on');
  toasted = gaming();
}
// A short press switches. A long one does nothing: on the Home button, that
// turns the gamepad itself off.
function modeButton(v) {
  var held = now() - modeAt;
  modeAt = v === 1 ? now() : 0;
  if (v === 1 || held > 1000 || fg === APP) return;
  setMode(paused() ? 'tv' : 'game');
}
function hasModeButton() { return Object.keys(jobs).some(function (n) { return jobs[n] === 'mode'; }); }
// Of webOS 4's toasts only the light kind, at the top right, shows an icon.
var ICON = __dirname + '/icon80.png';
function toast(s) {
  var plain = { sourceId: 'com.webos.app.home', message: s };
  if (!fs.existsSync(ICON)) return luna('notification/createToast', plain);
  luna('notification/createToast', { sourceId: plain.sourceId, message: s, type: 'light', iconUrl: ICON }, function (r) {
    if (r.returnValue === false) luna('notification/createToast', plain); // a TV without that kind
  });
}
// The TV reads gamepads too: each button moved its pointer to the center. So
// padhold keeps the pad from everything else, except while a game is in front or
// nothing is known to be. Told every few seconds, as it lets go when not told.
function holdPads() {
  var word = fg && !gaming() ? 'h' : paused() ? 'q' : 'f'; // q: free, and no stick events, to leave the CPU to the game
  Object.keys(pads).forEach(function (e) {
    var c = pads[e];
    if (!c.holds) return;
    if (word === 'q' && c.word !== 'q') c.letGo();
    c.stdin.write(c.word = word);
  });
}
setInterval(holdPads, 5000);
// A key or a click may open a game, which then needs the pad.
var looks = [];
function lookSoon() {
  looks.forEach(clearTimeout);
  looks = [1000, 3000, 7000, 15000].map(function (ms) { return setTimeout(ask, ms); });
}
function paused() { return gaming() && now() > override; }
// Runs fn if no game is in front, looking again when the last answer is old.
// In the settings app only moving, OK and Back work (nav), so that trying or
// choosing a button there never leaves the app or changes something.
function ifMenu(fn, nav) {
  var age = now() - fgAt;
  function go() { if (paused() || (fg === APP && !nav)) return; if (override > now()) override = Math.min(now() + 8000, overrideEnd); fn(); }
  if (age > 10000 || (fg === APP && !nav && age > 500) || (gaming() && age > 5000)) return ask(go);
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
// The TV's own pointer, moved the way LG's phone remote does: text commands to
// a socket of its network input service, each after its length in 4 bytes.
var TICK = 20, SPEED = 26; // ms, and pixels a tick with a stick held right over
var POINTER_MS = 15000; // how long after moving OK still clicks
var mouse = null, mousePath = '', connecting = false, mouseFailed = 0, mouseIdle = null, movedAt = 0;
function mouseSend(text) {
  if (mouse) {
    var b = new Buffer(4 + text.length);
    b.writeUInt32BE(text.length, 0); b.write(text, 4, text.length, 'ascii');
    mouse.write(b);
    clearTimeout(mouseIdle); mouseIdle = setTimeout(mouseClose, 20000);
    return true;
  }
  if (connecting || now() < mouseFailed) return false;
  connecting = true;
  function connect() {
    var s = net.connect(mousePath);
    s.on('connect', function () { connecting = false; mouse = s; mouseIdle = setTimeout(mouseClose, 20000); });
    s.on('error', function (e) { mousePath = ''; failed(e.message); });
    s.on('close', function () { if (mouse === s) mouse = null; });
    s.resume();
  }
  function failed(why) { log('pointer: ' + why); connecting = false; mouse = null; mouseFailed = now() + 5000; }
  if (mousePath) connect();
  else luna('service.networkinput/getPointerInputSocket', {}, function (r) {
    if (!/^\//.test(r.socketPath || '')) return failed('not offered by this TV');
    mousePath = r.socketPath; connect();
  });
  return false;
}
function mouseClose() { clearTimeout(mouseIdle); if (mouse) mouse.destroy(); mouse = null; }
function pointing() { return !!mouse && now() - movedAt < POINTER_MS; }
// One for each gamepad: turns how far a stick is pushed into steps of the pointer.
function Pointer() {
  var x = 0, y = 0, dx = 0, dy = 0, timer = null, allowed = false;
  function stop() { clearInterval(timer); timer = null; dx = dy = 0; }
  function tick() {
    if (off || listening || (allowed && paused())) return stop();
    if (!allowed) return;
    if (now() - fgAt > 2000) ask();
    var far = Math.min(1, Math.sqrt(x * x + y * y)); // slow near the middle, for aiming
    dx += x * far * SPEED; dy += y * far * SPEED;
    var ix = Math.round(dx), iy = Math.round(dy);
    if ((ix || iy) && mouseSend('type:move\ndx:' + ix + '\ndy:' + iy + '\ndown:0\n\n')) movedAt = now();
    dx -= ix; dy -= iy;
  }
  this.stop = function () { x = y = 0; stop(); };
  this.set = function (nx, ny) {
    var still = x === 0 && y === 0;
    if (Math.sqrt(nx * nx + ny * ny) < 0.15) return this.stop(); // the middle is never quite 0
    x = nx; y = ny;
    if (!still || off || listening) return;
    allowed = false;
    ifMenu(function () { allowed = true; }, true);
    clearInterval(timer); timer = setInterval(tick, TICK);
  };
}
var told = {};
function unused(n) { if (!told[n]) { told[n] = 1; log('button ' + n + ' is not used'); } }

function open(e, name) {
  var rest = new Buffer(0), isDown = {}, dir = {}, wide = /x-?box/i.test(name), pointer = new Pointer();
  // The right stick is on axes 3 and 4, or 2 and 5 on pads without those, where 2 and 5 are not triggers.
  var abs = parseInt(rd('/sys/class/input/' + e + '/device/capabilities/abs').split(/\s+/).pop(), 16) || 0;
  var rx = (abs & 0x18) === 0x18 ? 3 : 2, ry = rx === 3 ? 4 : 5;
  var pushed = { left: [0, 0], right: [0, 0] };
  note('pad: ' + e + ' ' + name);
  if (!off) toast('Gamepad remote ready');
  function axis(n, d, neg, pos) {
    if ((dir[n] || 0) === d) return;
    var id = e + 'a' + n;
    if (d) movedAt = 0; // the TV hides its pointer, so OK is OK again
    if (dir[n]) lift(id, isDown);
    dir[n] = d;
    if (d) press(id, d < 0 ? neg : pos, isDown, true);
  }
  function event(t, n, v) {
    if (t === 1 && v === 1 && off) return wake(); // any button, and it does nothing else
    if (t === 1 && v === 1 && listening) return heard(n);
    if (t === 1 && v === 1 && now() - fgAt > (gaming() ? 5000 : 2000)) ask(); // a game may have come or gone
    if (t === 1 && v === 1 && inGames[n] && fg !== APP) { isDown[e + 'b' + n] = 1; return hold(e + 'b' + n, KEYS[jobs[n]], true); }
    if (t === 1 && v === 1) {
      var job = jobs[n], id = e + 'b' + n;
      if (n === HOME_BUTTON && !hasModeButton()) { // whatever its job, holding it leaves a game
        clearTimeout(homeTimer);
        homeTimer = setTimeout(function () { homeTimer = null; if (gaming()) { note('home bar over the game'); override = now() + 8000; overrideEnd = now() + 30000; holdPads(); tap(HOME); } }, 2000);
      }
      var tilt = n === 317 ? pushed.left : n === 318 ? pushed.right : [0, 0];
      if ((job === 'screen' || job === 'mode') && Math.abs(tilt[0]) + Math.abs(tilt[1]) > 0.5) return; // clicked by accident while steering
      if (job === 'mode') return modeButton(1);
      if (job === 'screen') powerButton(1, n);
      else if (job === 'home') ifMenu(function () { clearTimeout(homeTimer); homeTimer = null; tap(HOME); });
      else if (job === 'ok' && pointing()) ifMenu(function () { mouseSend('type:click\n\n'); lookSoon(); }, n === A || n === B);
      else if (KEYS[job]) press(id, KEYS[job], isDown, n === A || n === B);
      else unused(n);
      if (job === 'ok' || job === 'back') barDone();
    } else if (t === 1 && v === 0) {
      if (n === HOME_BUTTON) { clearTimeout(homeTimer); homeTimer = null; }
      powerButton(0, n);
      if (jobs[n] === 'mode') modeButton(0);
      lift(e + 'b' + n, isDown);
    } else if (t === 3 && (n === 16 || n === 17)) {
      axis(n, v < 0 ? -1 : v > 0 ? 1 : 0, n === 16 ? LEFT : UP, n === 16 ? RIGHT : DOWN);
    } else if (t === 3 && (n === 0 || n === 1 || n === rx || n === ry)) {
      if (v < 0 || v > 255) wide = true;
      var x = wide ? v / 32768 : (v - 128) / 128;
      var stick = n < 2 ? 'left' : 'right', down = n === 1 || n === ry;
      if (listening && Math.abs(x) > 0.7) return heard(stick);
      pushed[stick][down ? 1 : 0] = x;
      if (jobs[stick] === 'pointer') pointer.set(pushed[stick][0], pushed[stick][1]);
      var d = x < -0.7 ? -1 : x > 0.7 ? 1 : (Math.abs(x) < 0.5 ? 0 : dir[n] || 0);
      if (jobs[stick] === 'arrows' || !d) axis(n, d, down ? UP : LEFT, down ? DOWN : RIGHT);
    }
  }
  function data(b) {
    b = Buffer.concat([rest, b]);
    for (var i = 0; i + 16 <= b.length; i += 16) event(b.readUInt16LE(i + 8), b.readUInt16LE(i + 10), b.readInt32LE(i + 12));
    rest = b.slice(i);
  }
  function gone() { delete pads[e]; clearTimeout(homeTimer); homeTimer = null; if (powerPress) { clearTimeout(powerPress.timer); powerPress = null; } pointer.stop(); releaseAll(); note('pad gone: ' + e); }
  function letGo() { // of the sticks: nothing tells where they go from here
    pointer.stop(); pushed = { left: [0, 0], right: [0, 0] };
    [0, 1, rx, ry].forEach(function (n) { axis(n, 0); });
  }
  // cat instead if padhold can't run: the TV then reads the pad too, but the remote works.
  function read(cmd) {
    var c, ended = false, reading = cmd === 'cat';
    try { c = cp.spawn(cmd, ['/dev/input/' + e]); } catch (err) { if (reading) return; log('cannot hold the pad: ' + err.message); return read('cat'); } // node 0.12 throws for some errors
    pads[e] = c; c.letGo = letGo;
    function end(why) {
      if (ended) return;
      ended = true;
      if (reading) return gone();
      log('cannot hold the pad: ' + why); rest = new Buffer(0); read('cat');
    }
    c.stdout.on('data', data);
    c.stdin.on('error', function () {});
    c.stderr.on('data', function (d) {
      String(d).trim().split('\n').forEach(function (l) {
        if (l === 'reading') { reading = c.holds = true; holdPads(); }
        else if (cmd !== 'cat' && l !== c.said) note(e + ': ' + (c.said = l));
      });
    });
    c.on('error', function (err) { end(err.message); });
    c.on('close', function (code) { end('ended with ' + code); });
  }
  read(__dirname + '/padhold');
}
// Has button 304 (A) and no Enter key. LG's own inputs have every key, so 304 too.
// Holding one breaks the TV: with "CHECK INPUT" held from the start, it never
// opened the input its pointer moves on.
function isPad(e) {
  if (/LGE|Smart Remote|CHECK INPUT/.test(nameOf(e))) return false;
  var w = rd('/sys/class/input/' + e + '/device/capabilities/key').split(/\s+/).reverse();
  function has(code) { return ((parseInt(w[code >> 5] || '0', 16) >>> (code & 31)) & 1) === 1; }
  return has(A) && !has(28);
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
note('started ' + rd(__dirname + '/version')); readButtons(); unmute(); ask(); scan(); setInterval(scan, 2000);
