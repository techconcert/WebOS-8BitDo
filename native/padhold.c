/*
 * padhold: reads a gamepad for pad.js and, while told to, keeps every other
 * program from reading it (EVIOCGRAB). Without that the TV itself reads the
 * gamepad too, and moves its pointer to the center at each button.
 *
 * Usage: padhold /dev/input/eventN
 *   stdout  the gamepad's events, as they come
 *   stdin   h: hold it from now on.  f: free for everyone.  q: free, and pass on
 *           only buttons and the D-pad. In a game the sticks send hundreds of
 *           events a second, which pad.js has no use for then.
 *           Sent again every few seconds: after 30 without a word the gamepad is
 *           freed, as pad.js may be stuck
 *   stderr  a line each time: reading, held, free
 *
 * It ends when stdin closes, so when pad.js ends in any way. The kernel frees
 * the gamepad when this ends in any way.
 */
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <stdio.h>
#include <string.h>
#include <sys/ioctl.h>
#include <time.h>
#include <unistd.h>
#include <linux/input.h>

#define QUIET_S 30

static void say(const char *s) { if (write(2, s, strlen(s)) < 0) _exit(1); }

static long seconds(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t); /* stands still while the TV sleeps */
  return (long)t.tv_sec;
}

/* Not in the middle of a press: whoever saw it start must see it end. */
static int at_rest(int fd) {
  unsigned char keys[KEY_MAX / 8 + 1];
  static const int axes[] = { ABS_X, ABS_Y, ABS_HAT0X, ABS_HAT0Y };
  size_t i;
  memset(keys, 0, sizeof keys);
  if (ioctl(fd, EVIOCGKEY(sizeof keys), keys) >= 0)
    for (i = 0; i < sizeof keys; i++) if (keys[i]) return 0;
  for (i = 0; i < sizeof axes / sizeof *axes; i++) {
    struct input_absinfo a;
    long range, off;
    if (ioctl(fd, EVIOCGABS(axes[i]), &a) < 0) continue;
    range = (long)a.maximum - a.minimum;
    off = 2L * a.value - a.maximum - a.minimum;
    if (range > 0 && (off > range / 3 || off < -(range / 3))) return 0;
  }
  return 1;
}

int main(int argc, char **argv) {
  int fd, want = 0, held = 0, quiet = 0;
  long heard = seconds();
  if (argc != 2 || (fd = open(argv[1], O_RDONLY | O_NONBLOCK)) < 0) { say("cannot open\n"); return 2; }
  say("reading\n");
  for (;;) {
    struct pollfd p[2] = { { fd, POLLIN, 0 }, { 0, POLLIN, 0 } };
    if (poll(p, 2, want == held ? 5000 : 50) < 0 && errno != EINTR) return 1;
    if (p[1].revents) {
      char c[64];
      ssize_t n = read(0, c, sizeof c);
      if (n == 0 || (n < 0 && errno != EINTR && errno != EAGAIN)) return 0;
      for (; n > 0; n--) {
        if (c[n - 1] != 'h' && c[n - 1] != 'f' && c[n - 1] != 'q') continue;
        want = c[n - 1] == 'h'; /* the last one */
        quiet = c[n - 1] == 'q';
        heard = seconds();
        break;
      }
    }
    if (want && seconds() - heard > QUIET_S) want = 0;
    if (p[0].revents) {
      struct input_event e[32];
      ssize_t n = read(fd, e, sizeof e), at = 0, w;
      if (n == 0 || (n < 0 && errno != EINTR && errno != EAGAIN)) return 0; /* unplugged */
      if (quiet && n > 0) {
        size_t i, kept = 0;
        for (i = 0; i < (size_t)n / sizeof *e; i++)
          if (e[i].type == EV_KEY || (e[i].type == EV_ABS && (e[i].code == ABS_HAT0X || e[i].code == ABS_HAT0Y)))
            e[kept++] = e[i];
        n = (ssize_t)(kept * sizeof *e);
      }
      while (at < n) {
        w = write(1, (char *)e + at, (size_t)(n - at));
        if (w < 0 && errno != EINTR) return 0;
        if (w > 0) at += w;
      }
    }
    if (held && !want) {
      ioctl(fd, EVIOCGRAB, 0);
      held = 0;
      say("free\n");
    } else if (want && !held && at_rest(fd)) {
      if (ioctl(fd, EVIOCGRAB, 1) == 0) { held = 1; say("held\n"); }
      else if (errno == ENODEV) return 0;
      else { /* told again in a few seconds, and tries again then */
        dprintf(2, "cannot hold: %s\n", strerror(errno));
        want = 0;
      }
    }
  }
}
