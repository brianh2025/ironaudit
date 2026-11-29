"""產生修改前／修改後對照圖（依 docs/ui-spec.md 第五節，交付審查用）
用法：python3 tools/ui-compare.py <修改前巡檢資料夾> <修改後巡檢資料夾> <輸出.png> 畫面名稱...
例：  python3 tools/ui-compare.py /tmp/before /tmp/after docs/reviews/img/x.png 390-查驗-查驗填報 320-稽核
畫面名稱即 tools/ui-audit.cjs 輸出的截圖檔名（不含 .png）。每列放 3 組對照。"""
import sys
from PIL import Image, ImageDraw, ImageFont

before, after, out, *names = sys.argv[1:]
try:  # 雲端環境沒有思源黑體，unifont 可顯示中文
    font = ImageFont.truetype('/usr/share/fonts/opentype/unifont/unifont.otf', 24)
except OSError:
    font = ImageFont.load_default()
pairs = []
for n in names:
    a, b = Image.open(f'{before}/{n}.png'), Image.open(f'{after}/{n}.png')
    im = Image.new('RGB', (a.width + b.width + 20, max(a.height, b.height) + 40), 'white')
    d = ImageDraw.Draw(im)
    d.text((5, 8), f'{n}｜修改前', fill='black', font=font)
    d.text((a.width + 25, 8), '修改後', fill=(200, 60, 0), font=font)
    im.paste(a, (0, 40)); im.paste(b, (a.width + 20, 40)); pairs.append(im)
rows = [pairs[i:i + 3] for i in range(0, len(pairs), 3)]
W = max(sum(p.width for p in r) + 20 * (len(r) - 1) for r in rows)
H = sum(max(p.height for p in r) for r in rows) + 20 * (len(rows) - 1)
canvas, y = Image.new('RGB', (W, H), (200, 200, 200)), 0
for r in rows:
    x = 0
    for p in r: canvas.paste(p, (x, y)); x += p.width + 20
    y += max(p.height for p in r) + 20
canvas.save(out, optimize=True)
print(out, canvas.size)
