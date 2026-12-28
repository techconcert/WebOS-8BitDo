#!/bin/sh
# Installs the gamepad remote on a rooted LG TV, over SSH. Run on your computer.
# Usage: ./install.sh <tv-ip> [--ok A|B]
set -e
usage() { echo "usage: ./install.sh <tv-ip> [--ok A|B]" >&2; exit 2; }

TV=""; OK=""
while [ $# -gt 0 ]; do
  case "$1" in
    --ok) [ $# -ge 2 ] || usage; OK=$2; shift ;;
    -*) usage ;;
    *) [ -z "$TV" ] || usage; TV=$1 ;;
  esac
  shift
done
[ -n "$TV" ] || usage

if [ -z "$OK" ]; then
  [ -t 0 ] || { echo "Choose the OK button with --ok A or --ok B." >&2; exit 2; }
  cat <<'EOF'
Which button should be OK? The other one becomes Back.

  A) The button marked A
     Nintendo style (B A Y X): the right button. Xbox style (A B X Y): the bottom button.
  B) The button marked B
     Nintendo style (B A Y X): the bottom button. Xbox style (A B X Y): the right button.

EOF
  printf 'A or B [A]: '
  read -r OK || true
  [ -n "$OK" ] || OK=A
fi
case "$OK" in
  [Aa]) OK=A ;;
  [Bb]) OK=B ;;
  *) echo "The OK button must be A or B." >&2; exit 2 ;;
esac

SRC=$(cd "$(dirname "$0")" && pwd)/src
echo "Installing on $TV, with $OK as OK ..."

# One connection: the files arrive as a tar on stdin, and this runs on the TV.
REMOTE='
D=/var/lib/webosbrew/pad-remote
H=/var/lib/webosbrew/init.d/60-pad-remote
fail() { echo "Not installed: $1" >&2; exit 1; }
[ -d /var/lib/webosbrew ] || fail "no Homebrew Channel found on this TV"
[ -x /usr/bin/node ] || fail "no /usr/bin/node on this TV"
grep -q "LGE RCU" /proc/bus/input/devices || fail "this TV has no LGE RCU input to send keys to"
rm -rf $D.new && mkdir -p $D.new /var/lib/webosbrew/init.d || fail "could not write to the TV"
tar -xof - -C $D.new && [ -s $D.new/pad.js ] && [ -s $D.new/ctl ] || fail "the files did not arrive"
echo "$OK" >$D.new/ok-button
[ -x $D/ctl ] && $D/ctl stop
rm -rf $D && mv $D.new $D || fail "could not put the files in place"
printf "#!/bin/sh\n[ -x $D/ctl ] && $D/ctl start\nexit 0\n" >$H
chmod +x $D/ctl $H
$D/ctl start
sleep 4
$D/ctl status
'
COPYFILE_DISABLE=1 tar --format=ustar -cf - -C "$SRC" pad.js ctl |
  ssh "root@$TV" "OK=$OK; $REMOTE"
