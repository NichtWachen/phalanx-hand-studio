"""Compose the native-renderer transparent exports into a labelled contact sheet."""
from PIL import Image, ImageDraw, ImageFont

items = [
    ('phalanx_open_cel_1200x1500.png', '舒展 · OPEN'),
    ('phalanx_peace_cel_1200x1500.png', '比耶 · PEACE'),
    ('phalanx_point_cel_1200x1500.png', '指向 · POINT'),
    ('phalanx_fist_cel_1200x1500.png', '轻握 · FIST'),
    ('phalanx_link_cel_1200x1500.png', '联动 · LINK (pad + index)'),
]
cell_w, cell_h = 440, 550
cols, rows = 3, 2
pad = 26
header = 40
sheet_w = cols * cell_w + (cols + 1) * pad
sheet_h = rows * (cell_h + header) + (rows + 1) * pad
sheet = Image.new('RGB', (sheet_w, sheet_h), (255, 255, 255))
draw = ImageDraw.Draw(sheet)
try:
    font = ImageFont.truetype(r'C:\Windows\Fonts\msyh.ttc', 17)
    small = ImageFont.truetype(r'C:\Windows\Fonts\consola.ttf', 13)
except Exception:
    font = ImageFont.load_default()
    small = ImageFont.load_default()
for idx, (fn, label) in enumerate(items):
    r, c = divmod(idx, cols)
    x = pad + c * (cell_w + pad)
    y = pad + r * (cell_h + header + pad)
    im = Image.open(f'docs/exports/{fn}').convert('RGBA')
    rgba = Image.new('RGBA', im.size, (0, 0, 0, 0))
    rgba.alpha_composite(im)
    bg = Image.new('RGBA', im.size, (255, 255, 255, 255))
    bg.alpha_composite(rgba)
    rgb = bg.convert('RGB').resize((cell_w, cell_h), Image.Resampling.LANCZOS)
    sheet.paste(rgb, (x, y))
    draw.rectangle([x, y, x + cell_w - 1, y + cell_h - 1], outline=(215, 211, 203), width=1)
    draw.text((x + 4, y + cell_h + 11), label, fill=(23, 21, 19), font=font)
    draw.text((x + cell_w - 6, y + cell_h + 15), f'PHALANX · {idx + 1:02d}', fill=(150, 144, 134), font=small, anchor='ra')
# Note for the blank 6th cell
r, c = divmod(len(items), cols)
x = pad + c * (cell_w + pad)
y = pad + r * (cell_h + header + pad)
draw.rectangle([x, y, x + cell_w - 1, y + cell_h - 1], outline=(232, 228, 220), width=1)
draw.text((x + cell_w / 2, y + cell_h / 2 - 10), 'PHALANX HAND STUDIO', fill=(170, 164, 154), font=small, anchor='ma')
draw.text((x + cell_w / 2, y + cell_h / 2 + 10), 'native Three.js renderer · 1200×1500', fill=(190, 184, 174), font=small, anchor='ma')
out = 'docs/screenshots/00-contact-sheet.png'
sheet.save(out)
print('WROTE', out, sheet.size)
