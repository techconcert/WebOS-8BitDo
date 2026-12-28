#!/bin/sh
# Removes the gamepad remote from the TV, over SSH. Run on your computer.
# Usage: ./uninstall.sh <tv-ip>
case "$1" in ''|-*) echo "usage: ./uninstall.sh <tv-ip>" >&2; exit 2 ;; esac

ssh "root@$1" '
D=/var/lib/webosbrew/pad-remote
H=/var/lib/webosbrew/init.d/60-pad-remote
[ -x $D/ctl ] && $D/ctl stop
rm -rf $D $D.new
rm -f $H /tmp/pad-remote.log /tmp/pad-remote.pid /tmp/pad-remote.loop
if [ -e $D ] || [ -e $H ]; then echo "Some files could not be removed." >&2; exit 1; fi
echo "Gamepad remote removed."
'
