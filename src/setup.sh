#!/bin/sh
# Runs on the TV, as root. Puts the files beside it in place and starts the helper.
# Usage: setup.sh A|B [app-dir]
#   app-dir: the TV app's folder, when the app installs it. The helper removes
#            itself once that app has been uninstalled.
SRC=$(cd "$(dirname "$0")" && pwd)
D=/var/lib/webosbrew/pad-remote
H=/var/lib/webosbrew/init.d/60-pad-remote
fail() { echo "Not installed: $1" >&2; exit 1; }

case "$1" in A|B) ;; *) fail "the OK button must be A or B" ;; esac
[ "$(id -u)" = 0 ] || fail "this needs root. Check Root status in the Homebrew Channel's settings"
[ -d /var/lib/webosbrew ] || fail "no Homebrew Channel found on this TV"
[ -x /usr/bin/node ] || fail "no /usr/bin/node on this TV"
grep -q "LGE RCU" /proc/bus/input/devices || fail "this TV has no LGE RCU input to send keys to"

rm -rf $D.new
mkdir -p $D.new /var/lib/webosbrew/init.d || fail "could not write to the TV"
for f in pad.js padhold ctl version; do
  [ -s "$SRC/$f" ] && cp "$SRC/$f" $D.new/ || fail "$f is missing"
done
[ -s "$SRC/icon80.png" ] && cp "$SRC/icon80.png" $D.new/ # for its messages
echo "$1" >$D.new/ok-button
[ -s $D/buttons ] && cp $D/buttons $D.new/ # an update keeps them
[ -s $D/history ] && cp $D/history $D.new/
[ -n "$2" ] && echo "$2" >$D.new/app-dir
chmod +x $D.new/ctl $D.new/padhold

[ -x $D/ctl ] && $D/ctl stop
rm -rf $D && mv $D.new $D || fail "could not put the files in place"
printf '#!/bin/sh\n[ -x %s/ctl ] && %s/ctl start\nexit 0\n' $D $D >$H
chmod +x $H
$D/ctl start
sleep 4
$D/ctl status
