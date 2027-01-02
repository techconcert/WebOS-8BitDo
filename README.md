# WebOS-8BitDo

Use an 8BitDo (or similar) USB gamepad as the remote for a **rooted LG webOS TV**: the home screen, Netflix, YouTube, Settings and other apps.

Android TV treats a gamepad as a remote out of the box. webOS mostly doesn't, even though games such as Moonlight can read the pad. This adds a small helper on the TV that turns gamepad presses into LG remote presses, and steps aside while you play.

- Choose what each button and stick does, on a picture of the controller.
- Move the TV's on-screen pointer with a stick, like a Magic Remote.
- Change the volume with L4 and R4 during a game, and switch between TV and Moonlight mode with a button.

Each version's changes are on the [releases page](https://github.com/techconcert/WebOS-8BitDo/releases).

> [!WARNING]
> This is unofficial software that runs as root on a rooted TV. **You install it at your own risk.** Read the [disclaimer](#disclaimer) first, especially if you own cows.

## Controls

| Gamepad | TV |
| :-- | :-- |
| D-pad or left stick | Move. Hold to repeat |
| Right stick | Moves the TV's on-screen pointer, like a Magic Remote. OK clicks |
| **A** or **B**, your choice | OK. The other one is Back |
| Home | Home screen |
| L1 / R1 | Volume down / up |
| L2 / R2 | Rewind / fast forward |
| Start | Settings |
| **R3** (click the right stick) | Screen and sound off. Press again, or press any button, to turn them back on |
| R3, held for 3 seconds | Turns the TV off for real. The gamepad can't turn it back on |
| Home, held for 2 seconds in a game app | Opens the TV's home bar over the game, unless a button has the TV / Moonlight mode job |

These are the jobs to begin with. X, Y, Select and L3 have none.

### Choosing what each button does

In the **Gamepad Remote** app, choose **Change button**, press the button on the gamepad, then pick its job. The picture shows what every button does. **Reset** brings the usual jobs back.

- **Jobs:** Home screen, Settings, Inputs, volume up and down, Mute, Screen off / on, TV / Moonlight mode, Play, Pause, Rewind, Fast forward, channel up and down, OK, Back, or nothing.
- **Sticks:** each one can move, be the pointer, or do nothing. Choose **Change button**, then push the stick.
- **A and B** are always OK and Back, either way round, and the D-pad always moves. So you can't lock yourself out.
- **Extra buttons,** such as L4, R4 or more buttons in the center, work if the gamepad sends a code of its own for them. The app asks where the button is the first time. L4 and R4 also work while a game is open, if their job is volume or mute. Many gamepads instead make them copies of other buttons, and then they do what that button does.
- **While the app is open,** only the D-pad, sticks, A and B do anything, so trying a button never leaves the app or changes something. The press that chooses a button does nothing else, even for A and B.

Updates keep your choices. Removing the helper deletes them.

### The pointer

Push the stick a little to aim, or all the way to cross the screen. For 15 seconds after it moves, OK clicks where the pointer is. After that, or once you use the D-pad, OK is the normal OK button again.

The pointer only works in apps that work with a Magic Remote's pointer. Like the other buttons, it's off while a game is open.

### Turning the TV off and on

This is about R3, or whichever button has the **Screen off / on** job.

In real standby the TV sleeps, and the helper sleeps with it, so a gamepad can't wake it. R3 therefore turns off the **screen and sound** and leaves the TV running, so that the gamepad can turn them back on. It also sends Pause, so press play to carry on watching.

The TV still uses a fair amount of power this way. For the night, hold R3 for 3 seconds, and turn the TV on with its own button, its remote or Wake-on-LAN. If the gamepad has gone to sleep, wake it first, then press R3.

R3 is left to the game while Moonlight, RetroArch or Chiaki is open.

### A or B for OK?

Controllers put A and B in different places, so you choose which one should be OK.

| Your controller | Choose A | Choose B |
| :-- | :-- | :-- |
| **Nintendo style** (B A Y X) | OK is the **right** button | OK is the bottom button |
| **Xbox style** (A B X Y) | OK is the bottom button | OK is the **right** button |

The choice goes by the button code the pad sends: 304 for A, 305 for B. Some pads or modes send them the other way round. If OK and Back come out swapped, switch to the other option.

## What you need

- A rooted LG TV with the [Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel), with **Root status** shown as `ok` in its settings.
- A gamepad that the TV sees as a standard gamepad. See the note on the controller it was tested with, below.

> [!NOTE]
> **Tested controller:** an 8BitDo with the Xbox button layout, on its USB dongle, **after a firmware modification to the controller** that makes it work in D-input mode. The dongle was plugged into the TV. A controller on its original firmware may show up differently, or not at all. If the app says it is waiting for a gamepad, that is the first thing to check.

## Install on the TV

![The Gamepad Remote app, with the controller style and OK button to choose](docs/app.png)

1. In the Homebrew Channel, open **Settings**, choose **Add repository**, and enter:

   ```
   https://raw.githubusercontent.com/techconcert/WebOS-8BitDo/main/repo.json
   ```

2. Go back to the app list, open **Gamepad Remote** and press **Install**.
3. Open **Gamepad Remote**, pick your controller style and OK button, and press **Install** there too.

The helper then starts by itself whenever the TV restarts. **Exit** closes the app and leaves the helper running. Open the app again to change the buttons, or to uninstall the helper. A swap takes effect straight away, and the bottom of the screen shows which button to press.

**To skip typing the address on the TV**, with SSH on, run this on a computer. It opens the Homebrew Channel with the address filled in:

```bash
ssh root@<tv-ip> "luna-send -n 1 luna://com.webos.applicationManager/launch '{\"id\":\"org.webosbrew.hbchannel\",\"params\":{\"launchMode\":\"addRepository\",\"url\":\"https://raw.githubusercontent.com/techconcert/WebOS-8BitDo/main/repo.json\"}}'"
```

The app checks GitHub for a newer version each time it opens, and shows a **Get** button when there is one. That opens the Homebrew Channel.

**To update,** install the new version in the Homebrew Channel, then open the app and press **Update**.

**To remove it,** press **Uninstall** in the app, then uninstall the app itself in the Homebrew Channel. If you only uninstall the app, the helper removes itself about 5 minutes later.

## Install from a computer instead

This needs a Mac or Linux computer on the same network (on Windows, use WSL), and SSH switched on in the Homebrew Channel. Restart the TV after switching SSH on.

```bash
ssh-copy-id root@<tv-ip>     # once, so you don't have to type the TV's password
git clone https://github.com/techconcert/WebOS-8BitDo.git
cd WebOS-8BitDo
./install.sh <tv-ip>
```

It asks whether A or B is OK. To skip the question, add `--ok A` or `--ok B`. It should end with `running`, and a line with `pad:` if the gamepad is awake.

Swap OK and Back later, or remove it:

```bash
ssh root@<tv-ip> /var/lib/webosbrew/pad-remote/ctl ok A
./uninstall.sh <tv-ip>
```

### TV mode and Moonlight mode

The gamepad goes to the game by itself when Moonlight, RetroArch or Chiaki is open, and back to the TV after. The TV shows "Gamepad Moonlight mode on" or "Gamepad TV mode on" each time.

To switch it yourself as well, give a button the **TV / Moonlight mode** job. Pick one that games don't use, such as Home, as the game sees the press too. Only a short press switches, so you can still hold Home to turn the gamepad off. Your choice lasts until another app opens.

## How it works

```
gamepad -> /dev/input/eventN -> padhold -> pad.js -> "LGE RCU" input -> webOS and its apps
```

1. **Finding the pad.** Every 2 seconds, `pad.js` looks through the TV's input devices for one that has button 304 (A), no Enter key, and isn't one of LG's own. You can plug the dongle in, or wake the pad, at any time.
2. **Reading it.** It reads the raw Linux input events from that device: buttons, the D-pad (axes 16 and 17) and the sticks (axes 0 and 1, and 2 and 5 or 3 and 4, with a dead zone).
   The TV reads gamepads too, and moves its pointer to the center at each button. So a small program, `padhold`, keeps the pad from everything else on the TV (`EVIOCGRAB`), except while a game is open. If the helper stops or crashes, Linux gives the pad back at once.
3. **Sending remote keys.** It writes the matching key to `LGE RCU`, the TV's own remote input, so webOS handles it like a remote press. Presses and releases are passed on separately, so long presses work, and it repeats the arrows and volume while they are held.
   The pointer is different: its moves and clicks go to webOS's network input service, the one LG's phone remote uses.
4. **Pausing for games.** It asks webOS which app is in front, and sends nothing while that is Moonlight, RetroArch or Chiaki. In the Gamepad Remote app, it sends only the arrows, OK and Back. Otherwise B in a game would also press Back on the TV. The helper lets go of the pad then, so the game gets every press. L4 and R4 are the exception: set to volume or mute, they do that in games too. The game still sees them, but most ignore them.
   During a game, `padhold` drops the sticks' events, so the helper has next to nothing to do.
5. **Getting out of a game.** Unless a button has the **TV / Moonlight mode** job, holding Home for 2 seconds opens the home bar and unpauses the helper until you press OK or Back, 8 seconds pass without a press, or 30 seconds pass in all. The game sees these presses too.

The front app is checked when you press something and a few times in the 15 seconds after, and the answer is reused for a few seconds. So a game opened some other way, such as from a phone, can miss your first press, and the first few after leaving one can be ignored.

### Button codes

| Gamepad | Code | Remote key | Code |
| :-- | --: | :-- | --: |
| A / B | 304 / 305 | OK, Back | 28, 412 |
| L1 / R1 | 310 / 311 | Volume down / up | 114 / 115 |
| L2 / R2 | 312 / 313 | Rewind / fast forward | 168 / 208 |
| Start | 315 | Settings | 139 |
| R3 | 318 | None: asks webOS to turn the screen off or on | |
| Home | 316 | Home | 125 |
| D-pad | axes 16, 17 | Up, down, left, right | 103, 108, 105, 106 |

These are the usual jobs. The app changes them, or from a computer, with the button's code and a job from `KEYS` in `src/pad.js` (or `home`, `screen`, `mode` or `none`):

```bash
ssh root@<tv-ip> /var/lib/webosbrew/pad-remote/ctl set 317 mute
ssh root@<tv-ip> /var/lib/webosbrew/pad-remote/ctl set right pointer   # or arrows, none
ssh root@<tv-ip> /var/lib/webosbrew/pad-remote/ctl reset
```

`ctl status` lists the codes of buttons without a job as you press them. To let another app have the gamepad, add part of its app ID to `GAMES` in the same file. `ctl status` lists the IDs of apps it has seen.

### What it puts on the TV

| File | What it is |
| :-- | :-- |
| `/var/lib/webosbrew/pad-remote/pad.js` | The helper. Runs on the TV's own Node.js |
| `/var/lib/webosbrew/pad-remote/padhold` | Reads the pad for the helper, and holds it. Built from `native/padhold.c` |
| `/var/lib/webosbrew/pad-remote/ctl` | Starts, stops and checks it |
| `/var/lib/webosbrew/pad-remote/ok-button` | `A` or `B` |
| `/var/lib/webosbrew/pad-remote/buttons` | The buttons you changed, if any |
| `/var/lib/webosbrew/pad-remote/history` | The last few hundred app and mode changes, to find out what went wrong. `ctl history` shows it |
| `/var/lib/webosbrew/pad-remote/icon80.png` | The icon on its messages |
| `/var/lib/webosbrew/pad-remote/muted` | Only there while R3 has the sound off |
| `/var/lib/webosbrew/pad-remote/version`, `app-dir` | Its version, and the app that installed it, if one did |
| `/var/lib/webosbrew/init.d/60-pad-remote` | Starts it with the TV |
| `/tmp/pad-remote.*` | Log and process IDs. Cleared when the TV restarts |

None of LG's own files are changed. The helper runs as root, which it needs to read and write input devices. It makes no network connections. The app makes one, to read `repo.json` on GitHub while it is open.

## Compatibility

Used on a real LG TV running **webOS 4.4.3**, with the controller above. Each release is also tested with a simulated gamepad on the same Node.js version as that TV (0.12.2).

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
| OK and Back are swapped | Pick the other OK button in the app, or use `ctl ok A` or `ctl ok B` |
| The pointer doesn't show or move | Run `ctl status` and look for a line with `pointer:`. This TV may not offer it |
| A game or app doesn't see the gamepad | Add its ID to `GAMES`, so the helper lets go of the pad there |
| The pointer jumps to the center, or one press counts twice | Something else reads the pad too. `ctl status` should have a line ending in `held` |
| Buttons do nothing right after a game | Wait a few seconds and press again |
| The app is stuck on "Checking the TV", or the Homebrew Channel can't install anything | Version 1.1 or 1.2 can cause this. Restart the TV, or run `ctl stop`, then install the newest version |
| Installing says "Not Found" | The Homebrew Channel is showing an old list. Press its refresh button, or close and reopen it, and wait a few minutes if the version hasn't changed |
| `Connection refused` | Switch SSH on in the Homebrew Channel, then restart the TV fully |
| The pad won't turn the TV on | It can only undo a short press of R3. From real standby, use Wake-on-LAN from a phone |

## Building the app

```bash
npm install -g @webos-tools/cli
scripts/build.py
```

`src/padhold` is committed ready-made. After changing `native/padhold.c`, build it with `pip install ziglang==0.14.1` and `native/build.py`.

`build.py` in `scripts` packs `app/` and `src/` into `dist/*.ipk` and writes `repo.json`, the catalog the Homebrew Channel reads. For a new release, raise `src/version` first, then commit both, and add a release on GitHub with the new `.ipk`.

## If things go haywire

This removes everything by hand, without the app or the scripts in this repository. Connect to the TV from a computer:

```bash
ssh root@<tv-ip>
```

Then paste these on the TV.

**1. Stop the helper and delete its files:**

```bash
kill $(cat /tmp/pad-remote.loop /tmp/pad-remote.pid)
rm -rf /var/lib/webosbrew/pad-remote /var/lib/webosbrew/pad-remote.new
rm -f /var/lib/webosbrew/init.d/60-pad-remote
rm -f /tmp/pad-remote.log /tmp/pad-remote.loop /tmp/pad-remote.pid
```

**2. Uninstall the TV app,** if you installed it. Press Ctrl+C once it stops printing:

```bash
luna-send -i luna://com.webos.appInstallService/dev/remove '{"id":"io.github.techconcert.gamepadremote","subscribe":true}'
```

**3. Restart the TV fully.** Unplug it for 30 seconds. With Quick Start+ on, the power button only puts it in standby.

| If | Do this |
| :-- | :-- |
| You only want to stop it for now | Unplug the dongle. The helper does nothing without a gamepad |
| You want it off, but not removed | `rm /var/lib/webosbrew/init.d/60-pad-remote`, then restart the TV. Installing again puts it back |
| SSH refuses the connection | Use Telnet if it is on: `telnet <tv-ip>`, then the same commands |
| The Homebrew Channel is stuck, with its buttons greyed out | Do step 1, then restart the TV |

To also remove the catalog, delete its address in the Homebrew Channel's settings.

## Disclaimer

This is a hobby project, provided **as is, with no warranty of any kind**. By installing it, you accept that anything that happens next is between you and your TV.

**The serious part**

- **Your warranty.** Rooting the TV or running unofficial software on it may void the warranty.
- **Your TV.** It runs as root and sends input to the system. It could make the TV misbehave, stop responding to its remote, fail to start properly or, at worst, stop working for good.
- **Your data and settings.** Something could be lost or changed. Restoring the TV to a working state may mean a factory reset, which can also remove root.
- **Your security.** A rooted TV with SSH or Telnet open is easier to break into. Use an SSH key, switch Telnet off, and never expose the TV to the internet.
- **Updates.** An LG firmware update can break this, remove root, or both.
- **No support.** Nobody is obliged to fix it, answer questions or replace your TV. The author and contributors accept no liability for any damage or loss, to the extent the law allows.
- **Not affiliated.** This project is not made, endorsed or supported by LG, 8BitDo, Microsoft, Nintendo, Netflix, Google or the webOS Homebrew project. Their names belong to them.

**The other part**

The author also accepts no responsibility for:

- space aliens abducting your cows, or returning them with opinions about your picture settings
- the TV becoming self-aware and only agreeing to play documentaries about toasters
- arguments over whether OK belongs on A or B, including ones that end friendships, marriages or treaties
- your cat learning to use the D-pad and developing expensive taste in streaming
- time lost to "just one more episode" now that the remote is already in your hands
- the old remote feeling hurt, and hiding in the sofa for good this time

If your cows do go missing, please check the barn before opening an issue.

## License

[MIT No Attribution (MIT-0)](LICENSE). Use, change, share or sell it, with no credit needed. It comes with no warranty, and the author accepts no liability, to the extent the law allows.

A few lines adapted from Glasshouse stay under its MIT license, which asks you to keep [its notice](THIRD-PARTY-NOTICES.md). The names and trademarks of LG, 8BitDo and others aren't covered.

## Credits

- [Glasshouse](https://github.com/rorygallagher2024/glasshouse), whose research notes document LG's key codes, the `LGE RCU` input and the pointer's commands on webOS 4.4.3.
- [webOS Gamepad Manager](https://github.com/lgeadriano-bot/webos-gamepad-manager), which does a similar job for Bluetooth gamepads.
