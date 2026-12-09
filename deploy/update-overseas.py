#!/usr/bin/env python3
"""Update only the overseas quote collector from a pinned public repository commit."""
from pathlib import Path
import argparse, re, shutil, subprocess, urllib.request

parser=argparse.ArgumentParser()
parser.add_argument('commit')
args=parser.parse_args()
if not re.fullmatch(r'[0-9a-f]{40}',args.commit):
    parser.error('Expected a full commit SHA')
root=Path.home()/'cybersecurity-monitor'
files=['src/robot-global.mjs','src/robot-history.mjs','src/live-local.mjs','src/public-relay.mjs',
       'public/lib/quote-status.js','data/robot-overseas.json',
       'test/robot-global.test.mjs','public/lib/robot-currency.js']
stage=root/'.deploy'/args.commit
backup=root/'.backups'/args.commit
existed={}
for name in files:
    target=stage/name
    target.parent.mkdir(parents=True,exist_ok=True)
    url='https://raw.githubusercontent.com/taebin-kim-0211/robot-monitor/'+args.commit+'/'+name
    with urllib.request.urlopen(url,timeout=30) as response:
        target.write_bytes(response.read())
    if target.suffix in ['.js','.mjs']:
        subprocess.run(['node','--check',str(target)],check=True)
for name in files:
    target=root/name
    existed[name]=target.exists()
    if target.exists():
        saved=backup/name
        saved.parent.mkdir(parents=True,exist_ok=True)
        if not saved.exists():shutil.copy2(target,saved)
try:
    for name in files:
        target=root/name
        target.parent.mkdir(parents=True,exist_ok=True)
        shutil.copy2(stage/name,target)
    result=subprocess.run(['node','--test','test/robot-global.test.mjs',
        'test/quote-status.test.mjs','test/public-live.test.mjs'],
        cwd=root,capture_output=True,text=True)
    print(result.stdout[-1800:])
    if result.returncode:
        print(result.stderr[-1800:])
        raise RuntimeError('Collector checks failed')
    subprocess.run(['sudo','systemctl','restart','cybersecurity-quotes'],check=True)
    subprocess.run(['systemctl','is-active','cybersecurity-quotes'],check=True)
    print('OVERSEAS_DEPLOY_OK',args.commit)
except Exception:
    for name in files:
        if existed[name]:shutil.copy2(backup/name,root/name)
    subprocess.run(['sudo','systemctl','restart','cybersecurity-quotes'],check=False)
    print('Previous collector files restored.')
    raise
