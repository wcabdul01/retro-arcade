import os, sys
from PIL import Image, ImageDraw, ImageFont
S = os.path.dirname(os.path.abspath(__file__))
FONT = r"C:\Users\Abdul\AI-Developed-Apps\retro-arcade\public\fonts\PressStart2P-Regular.ttf"
LIGHTEST, LIGHT, DARK, DARKEST = (0xAB,0xB1,0x8C), (0x7E,0x85,0x62), (0x54,0x5A,0x41), (0x16,0x17,0x0F)
SHOTS = [
  ("hub3", "16 CLASSIC GAMES", "ONE ARCADE, PLAYS OFFLINE"),
  ("bat", "RETRO CRICKET", "HIT IT FOR SIX!"),
  ("bowl", "BAT, BOWL, WIN", "THE 8-TEAM CUP"),
  ("kick", "RETRO KICK", "SIX-A-SIDE FOOTBALL CUP"),
  ("crane2", "CRANE DROP", "HOW HIGH CAN YOU BUILD?"),
  ("alley", "ALLEY ESCAPE", "OUTRUN THE DOG"),
  ("brickyard", "BRICK YARD", "FILL ROWS, NO RUSH"),
  ("star", "STAR DEFENDER", "HOLD THE LINE"),
  ("sudoku", "SUDOKU", "WITH NOTES AND HINTS"),
  ("solitaire", "SOLITAIRE", "KLONDIKE AND SPIDER"),
]
W, H = 1320, 2868
def grid(img, sp=22):
    ov = Image.new("RGBA", img.size, (0,0,0,0)); d = ImageDraw.Draw(ov)
    for x in range(0, W, sp): d.line([(x,0),(x,H)], fill=(22,23,15,18))
    for y in range(0, H, sp): d.line([(0,y),(W,y)], fill=(22,23,15,18))
    img.alpha_composite(ov)
def center(d, y, s, f, fill, shadow=None):
    b = d.textbbox((0,0), s, font=f); x = (W-(b[2]-b[0]))/2
    if shadow: d.text((x+shadow, y+shadow), s, font=f, fill=DARK)
    d.text((x, y), s, font=f, fill=fill)
out = os.path.join(S, "final"); os.makedirs(out, exist_ok=True)
for i, (name, title, sub) in enumerate(SHOTS, 1):
    img = Image.new("RGBA", (W, H), LIGHTEST + (255,)); grid(img); d = ImageDraw.Draw(img)
    ft = ImageFont.truetype(FONT, 66 if len(title) <= 16 else 58); fs = ImageFont.truetype(FONT, 38)
    center(d, 150, title, ft, DARKEST, shadow=7); center(d, 270, sub, fs, DARKEST)
    raw = Image.open(os.path.join(S, "raw", name + ".png")).convert("RGB")
    top, bottom = 410, 70; gh = H - top - bottom; gw = round(gh * raw.width / raw.height)
    game = raw.resize((gw, gh), Image.Resampling.LANCZOS); gx = (W - gw)//2; bd = 10
    d.rectangle([gx-bd, top-bd, gx+gw+bd-1, top+gh+bd-1], fill=DARKEST)
    img.paste(game, (gx, top))
    img.convert("RGB").save(os.path.join(out, f"{i:02d}-{name}.png"))
ims = [Image.open(os.path.join(out, f)).resize((264, 574)) for f in sorted(os.listdir(out))]
sheet = Image.new("RGB", (264*5, 574*2), LIGHT)
for i, im in enumerate(ims): sheet.paste(im, ((i%5)*264, (i//5)*574))
sheet.save(os.path.join(S, "sheet-final.png")); print("ok", len(ims))
