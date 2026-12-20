"""Build-time only. End users don't need Python, a compiler or a Python environment."""
from pathlib import Path
import hashlib, json, os, shutil, subprocess, sys, tarfile, urllib.request, zipfile

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT/'dist'/'sound-build'
HERE = ROOT/'sound'
MAC = sys.platform == 'darwin'
BIN = ROOT/'bin'/('mac-arm64' if MAC else '')/'sound'
VERSION = '1.24.4'
HEADERS = {'onnxruntime_c_api.h':'9ed0d7054a4e74249467365b25b415d36f51a44a6349e2a994a1812e4723d1e2',
           'onnxruntime_ep_c_api.h':'e94ac3490697bdb107844fa9d403952ee7136134132a057eae5c1207b57ce352'}
def digest(file):
    with file.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def get(name,url,checksum):
    target=CACHE/name
    if not target.is_file() or digest(target)!=checksum:
        tmp=target.with_suffix('.part')
        with urllib.request.urlopen(url,timeout=240) as r,tmp.open('wb') as f:shutil.copyfileobj(r,f)
        if digest(tmp)!=checksum:raise ValueError(name)
        tmp.replace(target)
    return target
def build():
    CACHE.mkdir(exist_ok=True,parents=True)
    BIN.mkdir(exist_ok=True,parents=True)
    for name,value in HEADERS.items():
        get(name,'https://raw.githubusercontent.com/microsoft/onnxruntime/v'+VERSION+'/include/onnxruntime/core/session/'+name,value)
    src=HERE/'worker.cpp'
    if MAC:
        archive='onnxruntime-osx-arm64-'+VERSION
        tgz=get('ort.tgz','https://github.com/microsoft/onnxruntime/releases/download/v'+VERSION+'/'+archive+'.tgz',
                '93787795f47e1eee369182e43ed51b9e5da0878ab0346aecf4258979b8bba989')
        with tarfile.open(tgz) as f:
            for name,dest in [('lib/libonnxruntime.'+VERSION+'.dylib','libonnxruntime.dylib'),('LICENSE','LICENSE'),('ThirdPartyNotices.txt','ThirdPartyNotices.txt')]:
                with f.extractfile(archive+'/'+name) as s,(BIN/dest).open('wb') as d:shutil.copyfileobj(s,d)
        subprocess.run(['xcrun','clang++','-std=c++17','-arch','arm64','-O3','-DNDEBUG','-I',CACHE,src,'-o',BIN/'separate'],check=True)
    elif sys.platform=='win32':
        package=json.loads((HERE/'windows-pack.json').read_text('utf8'))[0]
        archive=get('runtime.whl',package['url'],package['hash'])
        with zipfile.ZipFile(archive) as f:
            for filename in ['capi/onnxruntime.dll','LICENSE','ThirdPartyNotices.txt']:
                with f.open('onnxruntime/'+filename) as s,(BIN/Path(filename).name).open('wb') as d:shutil.copyfileobj(s,d)
        if digest(BIN/'onnxruntime.dll')!=package['files']['onnxruntime/capi/onnxruntime.dll']:raise ValueError('runtime')
        zig=ROOT/'dist'/'qa'/'cc'/'ziglang'/'zig.exe'
        env=dict(os.environ,ZIG_GLOBAL_CACHE_DIR=str(ROOT/'dist/qa/zig-cache'),ZIG_LOCAL_CACHE_DIR=str(ROOT/'dist/qa/zig-cache-local'))
        if not zig.exists() and not shutil.which('zig'):
            subprocess.run([sys.executable,'-m','pip','install','--only-binary=:all:','--no-deps','--target',zig.parent.parent,'ziglang==0.14.1'],check=True)
        subprocess.run([zig if zig.exists() else 'zig','c++','-std=c++17','-O3','-DNDEBUG','-Wno-macro-redefined','-s',
                        '-I',CACHE,'-target','x86_64-windows-gnu',src,'-lshell32','-o',BIN/'separate.exe'],env=env,check=True)
    else:raise SystemExit('Build on Windows x64 or Apple Silicon')
if __name__=='__main__':build()
