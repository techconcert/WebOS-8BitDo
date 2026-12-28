/* ES5 only: this runs in the TV's own browser. */
(function () {
  'use strict';
  var APP = '/media/developer/apps/usr/palm/applications/io.github.techconcert.gamepadremote';
  var CTL = '/var/lib/webosbrew/pad-remote/ctl';
  var VERSION = '@VERSION@';
  // Where each button sits. The code the pad sends goes with its letter.
  var LAYOUT = {
    xbox: { top: 'Y', left: 'X', right: 'B', bottom: 'A' },
    nintendo: { top: 'X', left: 'Y', right: 'A', bottom: 'B' }
  };
  var PLACE = { top: [320, 130], left: [130, 320], right: [510, 320], bottom: [320, 510] };

  var style = 'xbox', ok = 'A';
  var tv = null; // what is on the TV: { running, ok, version, pad }, or null before the first answer
  var busy = false, armed = null;

  function $(id) { return document.getElementById(id); }
  function all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
  function say(text, bad) { $('message').textContent = text || ''; $('message').className = bad ? 'bad' : ''; }

  try { if (LAYOUT[localStorage.getItem('style')]) style = localStorage.getItem('style'); } catch (e) {}

  // Runs a command as root, through the Homebrew Channel.
  function root(command, done) {
    var Bridge = window.PalmServiceBridge || window.WebOSServiceBridge, finished = false;
    function end(r) { if (finished) return; finished = true; clearTimeout(timer); done(r); }
    var timer = setTimeout(function () { end({ error: 'The Homebrew Channel did not answer. Restart the TV and try again.' }); }, 40000);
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

  function refresh(then) {
    root('echo "uid=$(id -u)"; [ -x ' + CTL + ' ] && ' + CTL + ' info; exit 0', function (r) {
      if (r.error) { say(r.error, true); $('status-text').textContent = 'Could not check the TV'; }
      else {
        var v = {};
        r.out.split('\n').forEach(function (l) { var i = l.indexOf('='); if (i > 0) v[l.slice(0, i)] = l.slice(i + 1).trim(); });
        var first = tv === null;
        tv = { installed: 'running' in v, running: v.running === '1', ok: v.ok, version: v.version, pad: v.pad };
        if (first && tv.installed && (tv.ok === 'A' || tv.ok === 'B')) ok = tv.ok;
        if (v.uid !== '0') say('The Homebrew Channel does not have root. Check Root status in its settings.', true);
      }
      draw();
      if (then) then(!r.error);
    });
  }

  function face() {
    var l = LAYOUT[style], html = '';
    Object.keys(PLACE).forEach(function (p) {
      var letter = l[p], x = PLACE[p][0], y = PLACE[p][1];
      var role = letter === ok ? 'ok' : (letter === 'A' || letter === 'B') ? 'back' : '';
      html += '<circle class="pad-circle ' + role + '" cx="' + x + '" cy="' + y + '" r="98"/>' +
        '<text class="pad-letter ' + (role ? role + '-letter' : '') + '" x="' + x + '" y="' + (y + 33) + '">' + letter + '</text>';
      if (role) html += '<text class="pad-tag" x="' + (x + 118) + '" y="' + (y + (p === 'bottom' ? 40 : 14)) + '">' + (role === 'ok' ? 'OK' : 'Back') + '</text>';
    });
    $('face').innerHTML = html;
  }

  function draw() {
    face();
    all('[data-style]').forEach(function (b) { pick(b, b.getAttribute('data-style') === style); });
    all('[data-ok]').forEach(function (b) { pick(b, b.getAttribute('data-ok') === ok); });
    $('where-a').textContent = style === 'xbox' ? 'The bottom button' : 'The right button';
    $('where-b').textContent = style === 'xbox' ? 'The right button' : 'The bottom button';
    if (!tv) return;
    $('dot').className = tv.running ? 'on' : '';
    $('status-text').textContent = !tv.installed ? 'Not installed'
      : !tv.running ? 'Installed, but not running'
      : tv.pad ? 'On, using ' + tv.pad : 'On, waiting for a gamepad';
    $('apply').textContent = !tv.installed ? 'Install' : !tv.running ? 'Start again' : tv.version !== VERSION ? 'Update' : 'Save';
    $('remove').classList.toggle('hidden', !tv.installed);
  }
  function pick(b, on) { b.classList.toggle('picked', on); b.setAttribute('aria-pressed', String(on)); }

  function work(button, label, command, success) {
    busy = true; disarm();
    var before = button.textContent;
    button.textContent = label; button.classList.add('busy'); say('');
    root(command, function (r) {
      refresh(function () {
        busy = false; button.classList.remove('busy');
        if (r.error) { if (tv && button === $('remove')) button.textContent = before; say(r.error, true); }
        else success();
        if (document.activeElement && document.activeElement.classList.contains('hidden') || document.activeElement === document.body) $('apply').focus();
      });
    });
  }

  function apply() {
    if (busy || !tv) return;
    if (tv.installed && tv.running && tv.version === VERSION && tv.ok === ok) return say('Already saved. ' + ok + ' is the OK button.');
    var fresh = !tv.installed;
    work($('apply'), fresh ? 'Installing…' : 'Saving…', 'sh ' + APP + '/payload/setup.sh ' + ok + ' ' + APP, function () {
      if (!tv.running) return say('Installed, but the helper is not running. Restart the TV and look again.', true);
      say((fresh ? 'Installed. ' : 'Saved. ') + ok + ' is the OK button' + (tv.pad ? '.' : '. Plug the dongle into the TV and turn the gamepad on.'));
    });
  }
  function disarm() { if (armed) { clearTimeout(armed); armed = null; $('remove').textContent = 'Remove'; } }
  function remove() {
    if (busy || !tv) return;
    if (!armed) {
      $('remove').textContent = 'Yes, remove';
      say('Your gamepad will stop working as a remote. Press again to remove it.');
      armed = setTimeout(function () { disarm(); say(''); }, 8000);
      return;
    }
    work($('remove'), 'Removing…', CTL + ' remove', function () {
      $('remove').textContent = 'Remove';
      say('Removed. You can uninstall this app in the Homebrew Channel.');
    });
  }

  all('[data-style]').forEach(function (b) {
    b.onclick = function () { if (busy) return; style = b.getAttribute('data-style'); try { localStorage.setItem('style', style); } catch (e) {} draw(); };
  });
  all('[data-ok]').forEach(function (b) {
    b.onclick = function () {
      if (busy) return;
      ok = b.getAttribute('data-ok'); draw();
      if (tv && tv.installed) say(tv.ok === ok ? '' : 'Choose ' + $('apply').textContent + ' to use ' + ok + ' as OK.');
    };
  });
  $('apply').onclick = apply;
  $('remove').onclick = remove;
  all('button').forEach(function (b) { b.onmouseenter = function () { b.focus(); }; });

  // Arrow keys: three rows of two buttons.
  var ROWS = [all('[data-style]'), all('[data-ok]'), [$('apply'), $('remove')]];
  function shown(b) { return !b.classList.contains('hidden'); }
  document.addEventListener('keydown', function (e) {
    var k = e.keyCode;
    if (k === 461 || k === 27) { // Back
      e.preventDefault();
      var sys = window.webOSSystem || window.PalmSystem;
      if (sys && sys.platformBack) sys.platformBack(); else window.close();
      return;
    }
    if (k < 37 || k > 40) return;
    e.preventDefault();
    var r = -1, c = 0;
    ROWS.forEach(function (row, i) { var j = row.indexOf(document.activeElement); if (j >= 0) { r = i; c = j; } });
    if (r < 0) return $('apply').focus();
    if (k === 37) c = 0; else if (k === 39) c = 1; else r = Math.max(0, Math.min(ROWS.length - 1, r + (k === 38 ? -1 : 1)));
    var b = ROWS[r][c]; if (!shown(b)) b = ROWS[r][0];
    b.focus();
  });

  draw();
  $('apply').focus();
  refresh();
  setInterval(function () { if (!busy && !document.hidden) refresh(); }, 5000);
})();
