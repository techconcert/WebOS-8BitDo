/* ES5 only: this runs in the TV's own browser. */
(function () {
  'use strict';
  var APP = '/media/developer/apps/usr/palm/applications/io.github.techconcert.gamepadremote';
  var CTL = '/var/lib/webosbrew/pad-remote/ctl';
  var VERSION = '@VERSION@';
  // Which letter sits where. The code the pad sends goes with its letter.
  var LAYOUT = {
    xbox: { top: 'y', left: 'x', right: 'b', bottom: 'a' },
    nintendo: { top: 'x', left: 'y', right: 'a', bottom: 'b' }
  };
  // The code each button sends. Pads differ in the extra ones: l4, r4, e1 and e2 are learned.
  var CODES = { a: 304, b: 305, x: 307, y: 308, l1: 310, r1: 311, l2: 312, r2: 313, select: 314, start: 315, home: 316, l3: 317, r3: 318 };
  var EXTRA = ['l4', 'r4', 'e1', 'e2'];
  var NAMES = { select: 'Select', start: 'Start', home: 'Home', e1: 'Center left', e2: 'Center right' };
  // As DEFAULTS and KEYS in pad.js.
  var DEFAULTS = { 310: 'voldown', 311: 'volup', 312: 'rewind', 313: 'forward', 315: 'settings', 316: 'home', 318: 'screen' };
  var JOBS = [
    ['none', 'Nothing'], ['home', 'Home screen'], ['settings', 'Settings'], ['inputs', 'Inputs'],
    ['volup', 'Volume up'], ['voldown', 'Volume down'], ['mute', 'Mute'], ['screen', 'Screen off / on'], ['mode', 'TV / Moonlight mode'],
    ['play', 'Play'], ['pause', 'Pause'], ['rewind', 'Rewind'], ['forward', 'Fast forward'],
    ['chup', 'Channel up'], ['chdown', 'Channel down'], ['ok', 'OK'], ['back', 'Back']
  ];

  var style = 'xbox', ok = 'A';
  var tv = null; // what is on the TV: { running, ok, version, pad, buttons }, or null before the first answer
  var busy = false, armed = null;
  var view = 'main'; // or listen, or pick: a place on the picture, or a job
  var editing = null; // the code of the button being changed
  var swapped = false; // OK and Back have just changed places, and neither has been pressed since

  function $(id) { return document.getElementById(id); }
  function all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
  function say(text, bad) { $('message').textContent = text || ''; $('message').className = bad ? 'bad' : ''; }

  try { if (LAYOUT[localStorage.getItem('style')]) style = localStorage.getItem('style'); } catch (e) {}

  // Runs a command as root, through the Homebrew Channel.
  function root(command, done) {
    var Bridge = window.PalmServiceBridge || window.WebOSServiceBridge, finished = false;
    function end(r) { if (finished) return; finished = true; clearTimeout(timer); done(r); }
    var timer = setTimeout(function () { end({ error: 'The Homebrew Channel is not answering. Restart the TV and try again.' }); }, 25000);
    if (!Bridge) return end({ error: 'This app only works on an LG TV.' });
    var bridge = new Bridge();
    bridge.onservicecallback = function (raw) {
      var r;
      try { r = JSON.parse(raw); } catch (e) { r = { returnValue: false }; }
      if (r.returnValue) return end({ out: r.stdoutString || '' });
      end({ out: r.stdoutString || '', error: (r.stderrString || r.errorText || 'The Homebrew Channel refused the command.').trim() });
    };
    root.bridge = bridge; // kept, or it can be collected before it answers
    bridge.call('luna://org.webosbrew.hbchannel.service/exec', JSON.stringify({ command: command }));
  }

  var asking = false;
  function refresh(then) {
    if (asking && !then) return; // the last question is still open
    asking = true;
    root('echo "uid=$(id -u)"; [ -x ' + CTL + ' ] && ' + CTL + ' info; exit 0', function (r) {
      asking = false;
      if (r.error) { say(r.error, true); $('status-text').textContent = 'Could not check the TV'; }
      else {
        var v = {};
        r.out.split('\n').forEach(function (l) { var i = l.indexOf('='); if (i > 0) v[l.slice(0, i)] = l.slice(i + 1).trim(); });
        var first = tv === null;
        tv = { installed: 'running' in v, running: v.running === '1', ok: v.ok, version: v.version, pad: v.pad, buttons: readButtons(v.buttons) };
        if (first && tv.installed && (tv.ok === 'A' || tv.ok === 'B')) ok = tv.ok;
        if (v.uid !== '0') say('The Homebrew Channel does not have root. Check Root status in its settings.', true);
      }
      draw();
      if (then) then(!r.error);
    });
  }

  // "318:none:r3,306:mute:l4," to { 318: { job, place }, ... }
  function readButtons(text) {
    var out = {};
    (text || '').split(',').forEach(function (b) { var w = b.split(':'); if (w.length === 3) out[w[0]] = { job: w[1], place: w[2] }; });
    return out;
  }
  function changed() { return (tv && tv.buttons) || {}; }
  function codeOf(place) {
    if (CODES[place]) return CODES[place];
    return +Object.keys(changed()).filter(function (c) { return changed()[c].place === place; })[0] || 0;
  }
  function placeOf(code) {
    var std = Object.keys(CODES).filter(function (p) { return CODES[p] === code; })[0];
    return std || (changed()[code] ? changed()[code].place : '');
  }
  function jobOf(code) {
    if (code === CODES.a || code === CODES.b) return (code === CODES.a) === (ok === 'A') ? 'ok' : 'back';
    return changed()[code] ? changed()[code].job : DEFAULTS[code] || 'none';
  }
  var STICK_JOBS = [['arrows', 'Move'], ['pointer', 'Pointer'], ['none', 'Nothing']];
  function stickJob(side) { return changed()[side] ? changed()[side].job : side === 'left' ? 'arrows' : 'pointer'; }
  function jobName(job) { return JOBS.filter(function (j) { return j[0] === job; })[0][1]; }
  function nameOf(place) { return NAMES[place] || place.toUpperCase(); }

  // The controller, and beside it what each button does. A button with no job has no label.
  function face() {
    var behind, shapes = '', labels = '', l = LAYOUT[style];
    function key(place, shape, x, y, letter, small) {
      var code = codeOf(place), job = jobOf(code);
      var look = !code ? 'unknown' : job === 'ok' || job === 'back' ? job : job === 'none' ? '' : 'on';
      shapes += '<g class="key" data-code="' + code + '">' + shape.replace('>', ' class="b ' + look + (code && code === editing ? ' edit' : '') + '">') +
        (letter ? '<text class="letter ' + look + (small ? ' small' : '') + '" x="' + x + '" y="' + y + '">' + letter + '</text>' : '') + '</g>';
      return code && job !== 'none' ? job : '';
    }
    function circle(x, y, r) { return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '"></circle>'; }
    function rect(x, y, w, h, r) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + r + '"></rect>'; }
    // side: end (left of the picture), start (right), middle (above and below)
    function label(job, name, x, y, side, line, oneLine) {
      if (!job || job === 'none') return;
      var what = job === 'arrows' ? 'Move' : job === 'pointer' ? 'Pointer' : job === 'screen' ? 'Screen off' : job === 'mode' ? 'TV / Moonlight' : jobName(job), tint = job === 'ok' ? ' ok' : '';
      labels += '<polyline class="lead" points="' + line + '"></polyline>';
      if (oneLine) labels += '<text x="' + x + '" y="' + y + '" text-anchor="' + side + '"><tspan class="name">' + name + '</tspan> <tspan class="job' + tint + '" dx="6">' + what + '</tspan></text>';
      else labels += '<text class="name" x="' + x + '" y="' + (y - 14) + '" text-anchor="' + side + '">' + name + '</text><text class="job' + tint + '" x="' + x + '" y="' + (y + 14) + '" text-anchor="' + side + '">' + what + '</text>';
    }
    // Behind the body: the triggers and bumpers, L4 and R4 beside them.
    label(key('l2', rect(300, 135, 96, 56, 20), 348, 164, 'L2', 1), 'L2', 195, 140, 'end', '205,136 300,155');
    label(key('r2', rect(684, 135, 96, 56, 20), 732, 164, 'R2', 1), 'R2', 885, 140, 'start', '875,136 780,155');
    label(key('l1', rect(284, 180, 136, 50, 18), 352, 206, 'L1', 1), 'L1', 195, 212, 'end', '205,208 284,204');
    label(key('r1', rect(660, 180, 136, 50, 18), 728, 206, 'R1', 1), 'R1', 885, 212, 'start', '875,208 796,204');
    label(key('l4', rect(428, 188, 50, 42, 12), 453, 211, 'L4', 1), 'L4', 245, 88, 'middle', '453,188 453,150 330,106');
    label(key('r4', rect(602, 188, 50, 42, 12), 627, 211, 'R4', 1), 'R4', 835, 88, 'middle', '627,188 627,150 750,106');
    behind = shapes + '<path class="body" d="M380 215C320 207 285 235 268 290C240 380 200 520 212 605C222 665 280 668 318 622C350 580 375 548 420 545L660 545C705 548 730 580 762 622C800 668 858 665 868 605C880 520 840 380 812 290C795 235 760 207 700 215L620 224L460 224Z"></path>';
    shapes = '';
    // Sticks and D-pad: moving is fixed, a click of a stick is a button.
    label(stickJob('left'), 'Left stick', 195, 312, 'end', '205,308 318,316');
    label(key('l3', circle(365, 320, 44), 365, 327, 'L3', 1), 'L3, click', 195, 392, 'end', '205,388 332,350');
    label(key('r3', circle(630, 440, 44), 630, 447, 'R3', 1), 'R3, click', 885, 496, 'start', '875,492 674,444');
    label(stickJob('right'), 'Right stick', 885, 572, 'start', '875,568 666,466');
    shapes += '<path class="b on" d="M432 388h36v34h34v36h-34v34h-36v-34h-34v-36h34z"></path>';
    label('arrows', 'D-pad', 195, 476, 'end', '205,472 398,442');
    // The four on the right. X or Y on the left is reached between its neighbours.
    [['top', 715, 270, 286, '742,270 875,279'], ['left', 665, 320, 332, '689,308 738,295 800,284 875,325'],
      ['right', 765, 320, 378, '792,322 875,371'], ['bottom', 715, 370, 424, '742,372 875,417']].forEach(function (p) {
      var letter = l[p[0]].toUpperCase();
      label(key(l[p[0]], circle(p[1], p[2], 27), p[1], p[2] + 10, letter), letter, 885, p[3], 'start', p[4], true);
    });
    // Up to five in the middle.
    label(key('select', circle(488, 300, 17), 0, 0, ''), 'Select', 428, 88, 'middle', '492,283 492,125 470,110');
    label(key('home', circle(540, 270, 20), 0, 0, ''), 'Home', 540, 34, 'middle', '540,250 540,58');
    label(key('start', circle(592, 300, 17), 0, 0, ''), 'Start', 652, 88, 'middle', '588,283 588,125 610,110');
    label(key('e1', circle(517, 362, 15), 0, 0, ''), nameOf('e1'), 440, 610, 'middle', '517,377 517,550 470,574');
    label(key('e2', circle(563, 362, 15), 0, 0, ''), nameOf('e2'), 640, 610, 'middle', '563,377 563,550 610,574');
    $('pad').innerHTML = behind + labels + shapes;
    all('.key').forEach(function (g) { g.onclick = function () { var c = +g.getAttribute('data-code'); if (c) edit(c); }; });
  }

  function show(v) {
    view = v;
    ['main', 'listen', 'pick'].forEach(function (n) { $('view-' + n).classList.toggle('hidden', n !== v); });
    if (v === 'main') { editing = null; }
    draw();
  }
  function ready() {
    if (busy || !tv) return false;
    if (!current()) { say(tv.installed ? 'Press ' + $('apply').textContent + ' first.' : 'Press Install first.'); return false; }
    return true;
  }
  // Asks the helper which button is pressed next. It keeps that press from the TV.
  var asked = 0;
  function change() {
    if (!ready()) return;
    if (!tv.pad) return say('Turn the gamepad on first.');
    var mine = ++asked;
    say(''); show('listen');
    $('listen-text').textContent = 'Get ready…';
    setTimeout(function () { if (mine === asked) $('listen-text').textContent = 'Press the button you want to change.'; }, 800);
    root(CTL + ' listen', function (r) {
      if (mine !== asked || view !== 'listen') return;
      var press = (/press=(\w*)/.exec(r.out || '') || [])[1];
      if (/^\d+$/.test(press || '')) { view = 'main'; return edit(+press); }
      if (press === 'left' || press === 'right') { view = 'main'; return editStick(press); }
      show('main'); $('change').focus();
      if (r.error) say(r.error, true);
      else say(press === 'move' ? 'The D-pad always moves.' : 'No button was pressed.');
    });
  }
  function pick(title, items, picked, chosen) {
    $('pick-label').textContent = title;
    $('pick').innerHTML = '';
    items.forEach(function (it, i) {
      if (i % 2 === 0) { var row = document.createElement('div'); row.className = 'pick-row'; $('pick').appendChild(row); }
      var b = document.createElement('button');
      b.textContent = it[1]; mark(b, it[0] === picked);
      b.onclick = function () { if (!busy) chosen(it[0]); };
      $('pick').lastChild.appendChild(b);
    });
    show('pick');
    ($('pick').querySelector('.picked') || $('pick').querySelector('button')).focus();
  }
  function edit(code) {
    if (view === 'pick' || !ready()) return;
    stopListening();
    var place = placeOf(code), letter = place.toUpperCase();
    editing = code; say('');
    if (place === 'a' || place === 'b') {
      return pick(letter + ' is', [['ok', 'OK'], ['back', 'Back']], jobOf(code), function (job) {
        show('main'); swap(job === 'ok' ? letter : other(letter)); keepFocus();
      });
    }
    if (place) return pickJob(code, place);
    pick('That is an extra button. Where is it?', EXTRA.map(function (p) {
      return [p, { l4: 'L4, back left', r4: 'R4, back right' }[p] || nameOf(p)];
    }), '', function (p) { pickJob(code, p); });
  }
  function pickJob(code, place) {
    pick(nameOf(place) + ' does', JOBS, jobOf(code), function (job) {
      save(code + ' ' + job + ' ' + place, nameOf(place) + ': ' + jobName(job) + '.');
    });
  }
  function editStick(side) {
    var name = side === 'left' ? 'Left stick' : 'Right stick';
    say('');
    pick(name + ' does', STICK_JOBS, stickJob(side), function (job) {
      save(side + ' ' + job, name + ': ' + STICK_JOBS.filter(function (j) { return j[0] === job; })[0][1] + '.');
    });
  }
  function save(what, done) {
    busy = true; say('Saving…');
    root(CTL + ' set ' + what, function (r) {
      refresh(function () {
        busy = false; show('main'); $('change').focus();
        if (r.error) say(r.error, true); else say(done);
      });
    });
  }
  function stopListening() { asked++; if (view === 'listen') root(CTL + ' cancel', function () {}); }
  function cancel() { stopListening(); show('main'); say(''); $('change').focus(); }

  // The newest version in the catalog on GitHub, if it is newer than this one.
  var CATALOG = 'https://raw.githubusercontent.com/techconcert/WebOS-8BitDo/main/repo.json';
  var newer = '';
  function isNewer(a, b) {
    a = a.split('.'); b = b.split('.');
    for (var i = 0; i < 3; i++) if (+a[i] !== +b[i]) return +a[i] > +b[i];
    return false;
  }
  function checkUpdate() { // says nothing if the TV is offline
    var x = new XMLHttpRequest();
    x.onload = function () {
      var v = '';
      try { v = JSON.parse(x.responseText).packages[0].manifest.version; } catch (e) {}
      if (!/^\d+\.\d+\.\d+$/.test(v) || !isNewer(v, VERSION)) return;
      newer = v;
      draw();
    };
    x.open('GET', CATALOG + '?' + Date.now());
    x.timeout = 15000;
    x.send();
  }
  function openStore() {
    say('Opening the Homebrew Channel. Refresh its list, then update Gamepad Remote there.');
    root("luna-send -n 1 luna://com.webos.applicationManager/launch '{\"id\":\"org.webosbrew.hbchannel\"}'", function (r) {
      if (r.error) say('Open the Homebrew Channel to get version ' + newer + '.', true);
    });
  }

  function draw() {
    face();
    all('[data-style]').forEach(function (b) { mark(b, b.getAttribute('data-style') === style); });
    all('[data-ok]').forEach(function (b) { mark(b, b.getAttribute('data-ok') === ok); });
    $('where-a').textContent = style === 'xbox' ? 'The bottom button' : 'The right button';
    $('where-b').textContent = style === 'xbox' ? 'The right button' : 'The bottom button';
    if (!tv) return;
    $('dot').className = tv.running ? 'on' : '';
    $('status-text').textContent = !tv.installed ? 'Not installed'
      : !tv.running ? 'Installed, but not running'
      : tv.pad ? 'On, using ' + tv.pad : 'On, waiting for a gamepad';
    if (!busy) $('apply').textContent = !tv.installed ? 'Install' : !tv.running ? 'Start again' : !current() ? 'Update' : 'Get ' + newer;
    $('apply').classList.toggle('hidden', current() && !busy && !newer);
    $('remove').classList.toggle('hidden', !tv.installed || view !== 'main');
    $('exit').classList.toggle('hidden', view !== 'main');
    if (view !== 'main') $('apply').classList.add('hidden');
    $('reset').classList.toggle('hidden', !Object.keys(tv.buttons).length);
    if (newer && current() && !busy && !$('message').textContent) say('Version ' + newer + ' is available.');
    // What the gamepad's buttons do right now.
    $('hint').classList.toggle('hidden', !tv.running || !tv.pad || busy || view === 'listen');
    $('hint-ok').textContent = tv.ok;
    $('hint-back').textContent = other(tv.ok);
    keepFocus();
  }
  // Whether the helper on the TV is running and is this app's version.
  function current() { return !!tv && tv.installed && tv.running && tv.version === VERSION; }
  function other(letter) { return letter === 'A' ? 'B' : 'A'; }
  function keepFocus() {
    var f = document.activeElement;
    if (view !== 'main' || (f && f !== document.body && visible(f))) return;
    (shown($('apply')) ? $('apply') : document.querySelector('[data-ok].picked')).focus();
  }
  function mark(b, on) { b.classList.toggle('picked', on); b.setAttribute('aria-pressed', String(on)); }

  function work(button, label, command, success) {
    busy = true; disarm();
    var before = 'Uninstall';
    button.textContent = label; button.classList.add('busy'); say('');
    root(command, function (r) {
      refresh(function () {
        busy = false; button.classList.remove('busy');
        if (button === $('remove')) button.textContent = before;
        if (r.error) say(r.error, true); else success();
        draw();
      });
    });
  }

  function apply() {
    if (busy || !tv) return;
    var fresh = !tv.installed, was = tv.installed ? tv.ok : ok;
    $('apply').classList.remove('hidden');
    work($('apply'), fresh ? 'Installing…' : 'Updating…', 'sh ' + APP + '/payload/setup.sh ' + ok + ' ' + APP, function () {
      if (!tv.running) return say('Installed, but the helper is not running. Restart the TV and look again.', true);
      swapped = was !== ok;
      say((fresh ? 'Installed.' : 'Updated.') + (tv.pad ? '' : ' Plug the dongle into the TV and turn the gamepad on.'));
    });
  }
  // Swaps OK and Back at once: a choice that waited for a Save would leave the
  // old button working, and pressing the new one would leave the app.
  function swap(letter) {
    if (busy || !tv || !tv.installed) { if (!busy) { ok = letter; draw(); } return; }
    if (tv.ok === letter && current()) return say(letter + ' is already OK.');
    ok = letter;
    if (!current()) return apply();
    busy = true; draw(); say('Swapping…');
    root(CTL + ' ok ' + letter, function (r) {
      refresh(function () {
        busy = false;
        if (r.error) { ok = tv.ok; say(r.error, true); }
        else { swapped = true; say('Swapped. ' + letter + ' is now OK, and ' + other(letter) + ' is Back.'); }
        draw();
      });
    });
  }
  // Uninstall and Reset ask for a second press.
  function disarm() { if (armed) { clearTimeout(armed.timer); armed.text.textContent = armed.was; armed = null; } }
  function sure(text, label, question) {
    if (armed && armed.text === text) { disarm(); return true; }
    disarm();
    armed = { text: text, was: text.textContent, timer: setTimeout(function () { disarm(); say(''); }, 8000) };
    text.textContent = label; say(question);
    return false;
  }
  function remove() {
    if (busy || !tv || !sure($('remove'), 'Yes, uninstall', 'Your gamepad will stop working as a remote. Press again to uninstall.')) return;
    work($('remove'), 'Uninstalling…', CTL + ' remove', function () {
      say('Uninstalled. To delete this app too, use the Homebrew Channel.');
    });
  }
  function reset() {
    if (!ready() || !sure($('reset-text'), 'Yes, reset', 'Every button except A and B goes back to its usual job. Press again to reset.')) return;
    busy = true; say('Resetting…');
    root(CTL + ' reset', function (r) {
      refresh(function () {
        busy = false; if (r.error) say(r.error, true); else say('Every button has its usual job again.');
        draw(); $('change').focus();
      });
    });
  }

  all('[data-style]').forEach(function (b) {
    b.onclick = function () { if (busy) return; style = b.getAttribute('data-style'); try { localStorage.setItem('style', style); } catch (e) {} draw(); };
  });
  all('[data-ok]').forEach(function (b) {
    b.onclick = function () { swap(b.getAttribute('data-ok')); };
  });
  // An update that is already on the TV comes before one that is not.
  $('apply').onclick = function () { if (newer && current()) { if (!busy) openStore(); } else apply(); };
  $('remove').onclick = remove;
  // Closes this app, which frees its memory. The helper carries on without it.
  $('exit').onclick = function () {
    if (busy) return;
    window.close();
    setTimeout(function () { root("luna-send -n 1 luna://com.webos.applicationManager/closeByAppId '{\"id\":\"io.github.techconcert.gamepadremote\"}'", function () {}); }, 1000);
  };
  $('change').onclick = change;
  $('reset').onclick = reset;
  // Only when the pointer itself moved, not when a button slid under it.
  var at = '';
  document.addEventListener('mousemove', function (e) {
    var now = e.clientX + ',' + e.clientY, b = e.target;
    if (now === at) return;
    at = now;
    while (b && b.nodeName !== 'BUTTON') b = b.parentNode;
    if (b) b.focus();
  });

  // Arrow keys: rows of two buttons.
  function rows() {
    if (view === 'listen') return [];
    if (view === 'pick') return all('.pick-row').map(function (r) { return [].slice.call(r.children); });
    return [all('[data-style]'), all('[data-ok]'), [$('change'), $('reset')], [$('apply'), $('remove'), $('exit')]];
  }
  function shown(b) { return !b.classList.contains('hidden'); }
  function visible(b) { return b.offsetWidth > 0; }
  document.addEventListener('keydown', function (e) {
    var k = e.keyCode;
    if (k === 461 || k === 27) { // Back
      e.preventDefault();
      if (busy) return; // still installing or swapping
      if (view !== 'main') return cancel();
      if (swapped) { swapped = false; return say(other(tv.ok) + ' is Back now. Press it again to leave, or press ' + tv.ok + ' for OK.'); }
      var sys = window.webOSSystem || window.PalmSystem;
      if (sys && sys.platformBack) sys.platformBack(); else window.close();
      return;
    }
    if (k === 13) swapped = false;
    if (k < 37 || k > 40) return;
    e.preventDefault();
    var r = -1, c = 0, list = rows();
    list.forEach(function (row, i) { var j = row.indexOf(document.activeElement); if (j >= 0) { r = i; c = j; } });
    if (!list.length) return;
    if (r < 0) { r = 0; c = 0; } else if (k === 37 || k === 39) { // past any that are hidden
      var to = c;
      do { to += k === 37 ? -1 : 1; } while (list[r][to] && !shown(list[r][to]));
      if (list[r][to]) c = to;
    }
    else do { r += k === 38 ? -1 : 1; } while (list[r] && !list[r].filter(shown).length);
    if (!list[r]) return;
    var b = list[r][c]; if (!b || !shown(b)) b = list[r].filter(shown)[0];
    if (b) b.focus();
  });

  draw();
  $('apply').focus();
  refresh();
  checkUpdate();
  // Tells the helper at once that this app is in front, or no longer is.
  function here() { if (current()) root(CTL + ' here', function () {}); }
  root('[ -x ' + CTL + ' ] && grep -q "  here)" ' + CTL + ' && ' + CTL + ' here; exit 0', function () {});
  document.addEventListener('visibilitychange', here);
  // GitHub can take 5 minutes to show a new version, so it looks again.
  function lookAgain() { if (!document.hidden) checkUpdate(); }
  document.addEventListener('visibilitychange', lookAgain);
  setInterval(lookAgain, 150000);
  setInterval(function () { if (!busy && !document.hidden) refresh(); }, 5000);
})();
