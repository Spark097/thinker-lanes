"""肖像徽章生成（离线脚本，网页本身不依赖它）。

流程：中文维基条目 → 条目主图文件名 → 从维基共享资源下载原图
     → OpenCV 找脸、裁成正方形 → 灰度、压 4 阶 → 染成所属大类的颜色（双色调）
     → 96×96 PNG，写进 web/packs/<pack>/portraits/，来源与授权写进 sources.json。

用法：python tools/portraits.py web/packs/c19
依赖：pip install "opencv-python-headless<4.13" pillow numpy（5.x 去掉了 CascadeClassifier）
人物可在 pack.json 里加 "wiki": "条目名" 覆盖默认的 full 名，或 "portraitFile": "文件名" 直接指定图片。
查询接口被限流时（429），加 --files tools/portrait_files.json：按表里的候选文件名直接下原图，
找不到的文件服务器会回 404，跳过换下一个；授权按“作者去世逾百年、预计公有领域、未核对”记录。
"""
import colorsys
import hashlib
import io
import json
import sys
import time
import urllib.parse
import urllib.request

import cv2
import numpy as np
from PIL import Image, ImageOps

# 维基的机器人政策要求 User-Agent 里带联系方式（网址或邮箱），否则回 429。
# 用环境变量 PORTRAIT_UA 传入，例如 "thinker-lanes-portraits/0.1 (https://example.org; you@example.org)"。
import os
UA = os.environ.get('PORTRAIT_UA', 'portrait-fetch-script/0.1')
API = 'https://zh.wikipedia.org/w/api.php'
HUES = [212, 18, 150, 275, 42, 190, 330]  # 与 web/engine/layout.js 一致
SIZE = 96


def get(url, tries=6):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (429, 503) and i < tries - 1:
                wait = 20 * (i + 1)
                print(f'  {e.code}，等 {wait}s', flush=True)
                time.sleep(wait)
                continue
            raise
    raise RuntimeError('retries exhausted')


def api(params):
    q = urllib.parse.urlencode({**params, 'format': 'json', 'formatversion': 2})
    data = json.loads(get(f'{API}?{q}'))
    time.sleep(3)  # 放慢，别撞限流
    return data


def page_images(titles):
    """条目名 → 主图文件名"""
    out = {}
    for i in range(0, len(titles), 40):
        chunk = titles[i:i + 40]
        d = api({'action': 'query', 'titles': '|'.join(chunk), 'prop': 'pageimages', 'piprop': 'name', 'redirects': 1})
        q = d.get('query', {})
        back = {t: t for t in chunk}
        for n in q.get('normalized', []):
            back[n['to']] = back.get(n['from'], n['from'])
        for r in q.get('redirects', []):
            back[r['to']] = back.get(r['from'], r['from'])
        for p in q.get('pages', []):
            if 'pageimage' in p:
                out[back.get(p['title'], p['title'])] = p['pageimage']
    return out


def image_info(files):
    """文件名 → {url, license, artist}"""
    out = {}
    for i in range(0, len(files), 40):
        chunk = files[i:i + 40]
        d = api({'action': 'query', 'titles': '|'.join('File:' + f for f in chunk), 'prop': 'imageinfo',
                 'iiprop': 'url|extmetadata', 'iiextmetadatafilter': 'LicenseShortName|Artist'})
        for p in d.get('query', {}).get('pages', []):
            ii = (p.get('imageinfo') or [{}])[0]
            meta = ii.get('extmetadata', {})
            name = p['title'].split(':', 1)[1].replace(' ', '_')
            out[name] = {
                'url': ii.get('url'),
                'page': ii.get('descriptionurl'),
                'license': meta.get('LicenseShortName', {}).get('value'),
                'artist': strip_tags(meta.get('Artist', {}).get('value', '')),
            }
    return out


def strip_tags(s):
    import re
    return re.sub(r'<[^>]+>', '', s or '').strip()[:120]


def commons_url(name, width=500):
    """缩略图地址。维基只接受固定几档宽度（120/250/330/500/960…），别档回 400；原图下载会被限流。"""
    name = name.replace(' ', '_')
    h = hashlib.md5(name.encode()).hexdigest()
    q = urllib.parse.quote(name)
    return f'https://upload.wikimedia.org/wikipedia/commons/thumb/{h[0]}/{h[:2]}/{q}/{width}px-{q}'


CASCADE = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')


def face_square(img):
    """找最大的脸，取以脸为中心、约 2.3 倍脸宽的正方形；找不到就取上部居中。"""
    w, h = img.size
    img = img.convert('RGB')
    arr = cv2.cvtColor(np.asarray(img), cv2.COLOR_RGB2GRAY)
    scale = 800 / max(w, h) if max(w, h) > 800 else 1
    small = cv2.resize(arr, (int(w * scale), int(h * scale))) if scale != 1 else arr
    faces = CASCADE.detectMultiScale(small, scaleFactor=1.1, minNeighbors=5, minSize=(30, 30))
    if len(faces):
        x, y, fw, fh = max(faces, key=lambda f: f[2] * f[3])
        x, y, fw, fh = [v / scale for v in (x, y, fw, fh)]
        cx, cy = x + fw / 2, y + fh * 0.55
        s = fw * 2.3
        found = True
    else:
        s = min(w, h) * 0.55
        cx, cy = w / 2, h * 0.08 + s / 2
        found = False
    s = min(s, w, h)
    x0 = min(max(0, cx - s / 2), w - s)
    y0 = min(max(0, cy - s / 2), h - s)
    return img.crop((int(x0), int(y0), int(x0 + s), int(y0 + s))), found


def duotone(img, hue):
    img = img.convert('RGB')
    g = ImageOps.autocontrast(img.convert('L'), cutoff=2)
    g = g.resize((SIZE, SIZE), Image.LANCZOS)
    g = ImageOps.posterize(g.convert('RGB'), 3).convert('L')  # 8 阶，小尺寸上比 4 阶更认得出脸
    r, gg, b = colorsys.hls_to_rgb(hue / 360, 0.78, 0.65)
    light = (int(r * 255), int(gg * 255), int(b * 255))
    return ImageOps.colorize(g, (14, 17, 22), light)


def main(pack_dir):
    pack = json.load(open(f'{pack_dir}/pack.json', encoding='utf-8'))
    fam_order = [f['id'] for f in sorted(pack['families'], key=lambda f: f['order'])]
    school_fam = {s['id']: s['family'] for s in pack['schools']}
    out_dir = f'{pack_dir}/portraits'
    import os
    os.makedirs(out_dir, exist_ok=True)
    src_path = f'{out_dir}/sources.json'
    sources = json.load(open(src_path, encoding='utf-8')) if os.path.exists(src_path) else {}

    def save(p, img, f, meta):
        crop, ok = face_square(img)
        hue = HUES[fam_order.index(school_fam[p['school']]) % len(HUES)]
        duotone(crop, hue).save(f'{out_dir}/{p["id"]}.png', optimize=True)
        sources[p['id']] = {'file': f, 'page': meta.get('page'), 'license': meta.get('license'),
                            'artist': meta.get('artist'), 'faceFound': ok}
        print(f'  ✓ {p["name"]}  {meta.get("license")}  {"" if ok else "(没找到脸，按上部居中裁)"}', flush=True)
        json.dump(sources, open(src_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

    todo = [p for p in pack['persons'] if p['id'] not in sources]
    if '--files' in sys.argv:
        cands = json.load(open(sys.argv[sys.argv.index('--files') + 1], encoding='utf-8'))
        for p in todo:
            for f in ([p['portraitFile']] if p.get('portraitFile') else []) + cands.get(p['id'], []):
                try:
                    raw = get(commons_url(f), tries=3)
                    img = Image.open(io.BytesIO(raw))
                    img.load()
                except Exception as e:  # noqa: BLE001
                    print(f'  · {p["name"]}：{f} 不行（{e}）', flush=True)
                    time.sleep(1)
                    continue
                save(p, img, f, {'page': 'https://commons.wikimedia.org/wiki/File:' + f,
                                 'license': '未核对（作者去世逾百年，预计公有领域）'})
                time.sleep(1)
                break
            else:
                print(f'  ✗ {p["name"]}：候选都不行', flush=True)
        print(f'完成：{len(sources)}/{len(pack["persons"])} 人有肖像', flush=True)
        link(pack_dir, sources)
        return
    titles = {p['id']: p.get('wiki') or p['full'] for p in todo if not p.get('portraitFile')}
    print(f'待处理 {len(todo)} 人，查条目主图…', flush=True)
    found = page_images(sorted(set(titles.values()))) if titles else {}
    files = {}
    for p in todo:
        f = p.get('portraitFile') or found.get(titles.get(p['id']))
        if f:
            files[p['id']] = f.replace(' ', '_')
    print(f'找到 {len(files)} 张，查授权…', flush=True)
    info = image_info(sorted(set(files.values()))) if files else {}

    for p in todo:
        f = files.get(p['id'])
        if not f:
            print(f'  ✗ {p["name"]}：条目没有主图', flush=True)
            continue
        meta = info.get(f, {})
        url = commons_url(f)
        try:
            raw = get(url)
            img = Image.open(io.BytesIO(raw))
            img.load()
        except Exception as e:  # noqa: BLE001
            print(f'  ✗ {p["name"]}：下载失败 {e}', flush=True)
            continue
        save(p, img, f, meta)
        time.sleep(1)
    print(f'完成：{len(sources)}/{len(pack["persons"])} 人有肖像', flush=True)
    link(pack_dir, sources)


def link(pack_dir, sources):
    """把下到的肖像写回 pack.json 的 portrait 字段"""
    path = f'{pack_dir}/pack.json'
    pack = json.load(open(path, encoding='utf-8'))
    for p in pack['persons']:
        if p['id'] in sources:
            p['portrait'] = f'portraits/{p["id"]}.png'
    json.dump(pack, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith('--') else 'web/packs/c19')
