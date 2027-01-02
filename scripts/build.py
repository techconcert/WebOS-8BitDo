#!/usr/bin/env python3
"""Builds the Homebrew Channel app and its catalog: dist/*.ipk and repo.json.

Needs LG's packager: npm install -g @webos-tools/cli (or name ares-package in
$ARES_PACKAGE). Raise src/version first for a new release.
"""
import hashlib, json, os, shutil, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = 'https://raw.githubusercontent.com/techconcert/WebOS-8BitDo/main/'
os.chdir(ROOT)
version = open('src/version').read().strip()
info = json.loads(open('app/appinfo.json').read().replace('@VERSION@', version))
app_id = info['id']
ares = os.environ.get('ARES_PACKAGE') or shutil.which('ares-package')
if not ares:
    sys.exit('ares-package not found: npm install -g @webos-tools/cli')

stage = 'build/' + app_id
shutil.rmtree('build', ignore_errors=True)
os.makedirs(stage)
for name in ('appinfo.json', 'index.html', 'style.css', 'app.js'):
    text = open('app/' + name, encoding='utf-8').read().replace('@VERSION@', version)
    open(stage + '/' + name, 'w', encoding='utf-8').write(text)
for name in ('icon80.png', 'icon130.png'):
    shutil.copy('app/' + name, stage)
shutil.copytree('src', stage + '/payload')
shutil.copy('app/icon80.png', stage + '/payload')  # for the helper's messages

os.makedirs('dist', exist_ok=True)
# Older packages stay in dist: a TV that loaded the catalog before a release
# still asks for the one it lists, and gets "Not Found" if that is gone.
subprocess.run([ares, '--no-minify', '--outdir', 'dist', stage], check=True)
shutil.rmtree('build')
ipk = 'dist/%s_%s_all.ipk' % (app_id, version)
data = open(ipk, 'rb').read()

description = 'Use an 8BitDo or similar USB gamepad as the TV remote, on the home screen and in apps. Choose whether A or B is OK.'
manifest = {
    'id': app_id, 'version': version, 'type': 'web', 'title': info['title'],
    'appDescription': description, 'iconUri': RAW + 'app/icon130.png',
    'sourceUrl': 'https://github.com/techconcert/WebOS-8BitDo', 'rootRequired': True,
    'ipkUrl': RAW + ipk, 'ipkHash': {'sha256': hashlib.sha256(data).hexdigest()}, 'ipkSize': len(data),
}
catalog = {
    'paging': {'page': 1, 'count': 1, 'maxPage': 1, 'itemsTotal': 1, 'prevUrl': None, 'nextUrl': None},
    'packages': [{
        'id': app_id, 'title': info['title'], 'iconUri': manifest['iconUri'],
        'manifest': manifest, 'pool': 'main', 'shortDescription': description,
        # HTML that starts with a <p>: the Homebrew Channel moves it up by one line,
        # so the first line of plain text is cut off.
        'fullDescriptionUrl': RAW + 'app/description.html',
    }],
}
with open('repo.json', 'w') as f:
    json.dump(catalog, f, indent=2)
    f.write('\n')
print('built', ipk, len(data), 'bytes')
