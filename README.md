# WebOS-8BitDo

Use an 8BitDo (or similar) USB gamepad as the remote for a **rooted LG webOS TV**: the home screen, Netflix, YouTube, Settings and other apps.

Android TV treats a gamepad as a remote out of the box. webOS mostly doesn't, even though games such as Moonlight can read the pad. This adds a small helper on the TV that turns gamepad presses into LG remote presses, and steps aside while you play.

## Controls

| Gamepad | TV |
| :-- | :-- |
| D-pad or left stick | Move. Hold to repeat |
| **A** or **B**, your choice | OK. The other one is Back |
| Home | Home screen |
| L1 / R1 | Volume down / up |
| L2 / R2 | Rewind / fast forward |
| Start | Settings |
| Home, held for 2 seconds in a game app | Opens the TV's home bar over the game |

X, Y, Select and the right stick do nothing.

### A or B for OK?

Controllers put A and B in different places, so the installer asks which one should be OK.

| Your controller | Choose A | Choose B |
| :-- | :-- | :-- |
| **Nintendo style** (B A Y X) | OK is the **right** button | OK is the bottom button |
| **Xbox style** (A B X Y) | OK is the bottom button | OK is the **right** button |

The choice goes by the button code the pad sends: 304 for A, 305 for B. Some pads or modes send them the other way round. If OK and Back come out swapped, switch to the other option.

## What you need

- A rooted LG TV with the [Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel), and SSH switched on in its settings. Restart the TV after switching SSH on.
- A gamepad that the TV sees as a standard gamepad. This was made with an 8BitDo in **D-input** mode on its USB dongle, plugged into the TV.
- A Mac or Linux computer on the same network (on Windows, use WSL).

Setting up an SSH key first saves typing the TV's password:

```bash
ssh-copy-id root@<tv-ip>
```

## Install

```bash
git clone https://github.com/techconcert/WebOS-8BitDo.git
cd WebOS-8BitDo
./install.sh <tv-ip>
```

It asks whether A or B is OK. To skip the question:

```bash
./install.sh <tv-ip> --ok B
```

It should end with `running`, and a line starting with `pad:` if the gamepad is awake. The helper starts by itself whenever the TV restarts. Run the installer again to update it.

**To swap OK and Back later:**

```bash
ssh root@<tv-ip> /var/lib/webosbrew/pad-remote/ctl ok A
```

## Remove

```bash
./uninstall.sh <tv-ip>
```

This stops the helper and deletes everything the installer added.

## How it works

```
gamepad -> /dev/input/eventN -> pad.js -> "LGE RCU" input -> webOS and its apps
```

1. **Finding the pad.** Every 2 seconds, `pad.js` looks through the TV's input devices for one that has button 304 (A) and isn't one of LG's own. You can plug the dongle in, or wake the pad, at any time.
2. **Reading it.** It reads the raw Linux input events from that device: buttons, the D-pad (axes 16 and 17) and the left stick (axes 0 and 1, with a dead zone).
3. **Sending remote keys.** It writes the matching key to `LGE RCU`, the TV's own remote input, so webOS handles it like a remote press. Presses and releases are passed on separately, so long presses work, and it repeats the arrows and volume while they are held.
4. **Pausing for games.** It asks webOS which app is in front, and sends nothing while that is Moonlight, RetroArch or Chiaki. Otherwise B in a game would also press Back on the TV. The game still gets every press, because the helper only listens to the pad and never takes it over.
5. **Getting out of a game.** Holding Home for 2 seconds opens the home bar and unpauses the helper until about 8 seconds pass without a press. The game sees these presses too.

The front app is checked only when you press something, and the answer is reused for a few seconds. So the first press after opening a game can occasionally reach the TV as well, and the first few after leaving one can be ignored.

### Button codes

| Gamepad | Code | Remote key | Code |
| :-- | --: | :-- | --: |
| A / B | 304 / 305 | OK, Back | 28, 412 |
| L1 / R1 | 310 / 311 | Volume down / up | 114 / 115 |
| L2 / R2 | 312 / 313 | Rewind / fast forward | 168 / 208 |
| Start | 315 | Settings | 139 |
| Home | 316 | Home | 125 |
| D-pad | axes 16, 17 | Up, down, left, right | 103, 108, 105, 106 |

To change a button, edit `KEYS` in `src/pad.js` and run the installer again. To pause for another app, add part of its app ID to `GAMES` in the same file. `ctl status` lists the IDs of apps it has seen.

### What it puts on the TV

| File | What it is |
| :-- | :-- |
| `/var/lib/webosbrew/pad-remote/pad.js` | The helper. Runs on the TV's own Node.js |
| `/var/lib/webosbrew/pad-remote/ctl` | Starts, stops and checks it |
| `/var/lib/webosbrew/pad-remote/ok-button` | `A` or `B` |
| `/var/lib/webosbrew/init.d/60-pad-remote` | Starts it with the TV |
| `/tmp/pad-remote.*` | Log and process IDs. Cleared when the TV restarts |

None of LG's own files are changed. The helper runs as root, which it needs to read and write input devices. It makes no network connections.

## Compatibility

Written for **webOS 4.4.3** with an 8BitDo pad in D-input mode. The button codes were read from that pad on that TV. The rest was tested with a simulated gamepad on the same Node.js version as the TV (0.12.2).

Other versions are untested:

- **webOS 6 and newer** may not open Home from key 125, because Home is a separate app there.
- **TVs with 64-bit Node.js** won't work without a change, because input events there are 24 bytes rather than 16.

## If something doesn't work

Check it first:

```bash
ssh root@<tv-ip> /var/lib/webosbrew/pad-remote/ctl status
```

| Problem | Try |
| :-- | :-- |
| No `pad:` line | Wake the pad, and check the dongle is in the **TV**. The pad must be in a mode the TV sees as a gamepad, such as D-input |
| OK and Back are swapped | `ctl ok A` or `ctl ok B` |
| One press counts twice in an app | That app reads the gamepad itself. Add its ID to `GAMES` |
| Buttons do nothing right after a game | Wait a few seconds and press again |
| `Connection refused` | Switch SSH on in the Homebrew Channel, then restart the TV fully |
| The pad won't turn the TV on | The helper only runs while the TV is on. Use Wake-on-LAN from a phone |

## Credits

- [Glasshouse](https://github.com/rorygallagher2024/glasshouse), whose research notes document LG's key codes and the `LGE RCU` input on webOS 4.4.3.
- [webOS Gamepad Manager](https://github.com/lgeadriano-bot/webos-gamepad-manager), which does a similar job for Bluetooth gamepads.
