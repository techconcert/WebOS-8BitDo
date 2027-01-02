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

# One connection: the files arrive as a tar on stdin, and setup.sh runs on the TV.
COPYFILE_DISABLE=1 tar --format=ustar -cf - -C "$SRC" pad.js padhold ctl version setup.sh -C ../app icon80.png |
  ssh "root@$TV" "T=/tmp/pad-remote-setup; rm -rf \$T; mkdir -p \$T && tar -xof - -C \$T && sh \$T/setup.sh $OK; r=\$?; rm -rf \$T; exit \$r"
