#!/usr/bin/env python3
"""Builds src/padhold for the TV: a static 32-bit ARM program that needs none of
the TV's own libraries. Commit the result: the app and install.sh ship it.

    pip install ziglang==0.14.1
    native/build.py            build src/padhold
    native/build.py --check    is the committed one what the source builds?
"""
import filecmp, os, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), 'src', 'padhold')


def build(out):
    try:
        import ziglang
    except ImportError:
        sys.exit('needs Zig: pip install ziglang==0.14.1')
    zig = os.path.join(os.path.dirname(ziglang.__file__), 'zig')
    subprocess.run([zig, 'cc', '-target', 'arm-linux-musleabi', '-std=gnu99', '-Os', '-static', '-s',
                    '-Wall', '-Wextra', '-Werror', '-o', out, os.path.join(HERE, 'padhold.c')], check=True)
    os.chmod(out, 0o755)


if sys.argv[1:] == ['--check']:
    with tempfile.TemporaryDirectory() as tmp:
        build(os.path.join(tmp, 'padhold'))
        if not filecmp.cmp(os.path.join(tmp, 'padhold'), OUT, shallow=False):
            sys.exit('src/padhold is not what its source builds')
    print('src/padhold is what its source builds')
else:
    build(OUT)
    print('built', OUT, os.path.getsize(OUT), 'bytes')
