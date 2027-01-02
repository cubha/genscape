# 스팀에 없는 게임의 표지: art.json(이름 → [파일 이름, 그림 주소])의 그림을 받아 결과 화면 크기로 맞춘다 → public/c/{파일 이름}.jpg
# 가로 그림은 잘라 채우고, 아이콘·세로 상자·로고는 흐린 배경 위에 통째로 얹는다. 쓰기: python3 tools/art.py (Pillow 필요)
import io, json, os, time, urllib.request
from PIL import Image, ImageFilter, ImageEnhance, ImageOps
D = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); W, H = 690, 322
os.makedirs(f'{D}/public/c', exist_ok=True)
for name, (key, url) in json.load(open(f'{D}/art.json', encoding='utf-8')).items():
    out = f'{D}/public/c/{key}.jpg'
    if os.path.exists(out): continue
    for wait in (5, 30, 0): # 위키백과는 잇달아 받으면 잠시 막는다
        try:
            b = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (compatible; cover-fetch/1.0)'}), timeout=20).read(30_000_000)
            im = Image.open(io.BytesIO(b)).convert('RGBA'); break
        except Exception as e: im = None; err = e; time.sleep(wait)
    if not im: print('못 받음', name, err); continue
    clear = sum(im.resize((40, 40)).getchannel('A').histogram()[128:]) < 1300 # 투명한 곳이 많은 로고(모서리만 둥근 그림은 아니다)
    if clear: im = im.crop(im.getchannel('A').getbbox())
    if not clear and 1.5 <= im.width / im.height <= 2.7: pic = ImageOps.fit(im.convert('RGB'), (W, H), Image.LANCZOS)
    else:
        flat = Image.new('RGBA', im.size, '#2b201c'); flat.alpha_composite(im)
        s = im.resize((40, 40)); px = [p for p in (s.getpixel((x, y)) for x in range(40) for y in range(40)) if p[3] > 128]; dark = clear and sum(sum(p[:3]) for p in px) / max(1, len(px)) < 240 # 투명 바탕의 어두운 로고는 밝은 바탕에
        pic = Image.new('RGB', (W, H), '#d9cdb4' if dark else '#2b201c') if clear else ImageEnhance.Brightness(ImageOps.fit(flat.convert('RGB'), (W, H)).filter(ImageFilter.GaussianBlur(28))).enhance(.6)
        k = min(W * .8 / im.width, H * (.62 if clear else .9) / im.height); im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
        pic.paste(im, ((W - im.width) // 2, (H - im.height) // 2), im)
    pic.save(out, quality=84)
