#!/bin/sh
# Finds out why the TV's pointer doesn't show. Runs on the TV, in a terminal:
#   T=root@<tv-ip>; ssh $T 'cat >/tmp/pt.sh' <scripts/pointer-test.sh; ssh -t $T sh /tmp/pt.sh
# Changes nothing: it stops the helper for a moment, then starts it again.
D=/var/lib/webosbrew/pad-remote
export PATH=/bin:/sbin:/usr/bin:/usr/sbin:$PATH
yes_no() { printf '%s [y/n] ' "$1"; read -r a; echo "   $2: $a" >>/tmp/pt.txt; }
circle() { # moves the pointer around for 5 seconds, without the gamepad or the helper
  /usr/bin/node -e '
    var cp = require("child_process"), net = require("net");
    cp.execFile("/usr/bin/luna-send", ["-n", "1", "luna://com.webos.service.networkinput/getPointerInputSocket", "{}"], { timeout: 5000 }, function (e, so) {
      var r = {}; try { r = JSON.parse(String(so)); } catch (x) {}
      console.log("   service: " + (e ? e.message : "") + String(so).trim());
      if (!/^\//.test(r.socketPath || "")) return;
      var s = net.connect(r.socketPath), n = 0;
      s.on("error", function (x) { console.log("   socket: " + x.message); process.exit(0); });
      s.on("close", function () { console.log("   socket closed after " + n + " moves"); process.exit(0); });
      s.resume();
      s.on("connect", function () {
        setInterval(function () {
          if (++n > 250) return s.end();
          var t = "type:move\ndx:" + Math.round(12 * Math.cos(n / 12)) + "\ndy:" + Math.round(12 * Math.sin(n / 12)) + "\ndown:0\n\n";
          var b = new Buffer(4 + t.length); b.writeUInt32BE(t.length, 0); b.write(t, 4, t.length, "ascii"); s.write(b);
        }, 20);
      });
    });' >>/tmp/pt.txt 2>&1
}
devices() {
  echo "-- input devices, and which of them the TV reads"
  awk -F'"' '/^N:/ { n = $2 } /^H:/ { sub(/.*Handlers=/, ""); print "   " n ": " $0 }' /proc/bus/input/devices
  for p in /proc/[0-9]*; do
    f=$(ls -l $p/fd 2>/dev/null | sed -n 's|.*/dev/input/||p; s|.*/dev/uinput|uinput|p' | tr '\n' ' ')
    [ -n "$f" ] && echo "   $(tr '\0' ' ' <$p/cmdline | cut -c1-60): $f"
  done
}
[ -x $D/ctl ] || { echo "Gamepad Remote's helper is not installed."; exit 1; }
trap '$D/ctl start; rm -f /tmp/pt.sh /tmp/pt.txt' EXIT
trap 'exit 1' INT TERM HUP
{ echo "== pointer test, up $(cut -d. -f1 /proc/uptime) s, version $(cat $D/version)"
  echo "-- helper"; $D/ctl status | sed 's/^/   /'; devices; } >/tmp/pt.txt 2>&1

echo "Leave the gamepad alone and watch the TV for 5 seconds."
circle
yes_no "1. Did an arrow move in circles?" "arrow with the pad held"
$D/ctl stop
echo "The gamepad is off as a remote for now. Press X on it a few times, and push both sticks around."
printf 'Then press Enter here, and watch the TV again. '; read -r a
circle
yes_no "2. Did an arrow show this time?" "arrow with the pad free"
devices >>/tmp/pt.txt 2>&1
echo; echo "Done. The gamepad works again in a few seconds. Copy everything below:"; echo
cat /tmp/pt.txt
