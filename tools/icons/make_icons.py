"""Achievement icons (style B, "handheld screen") and the notification icon
(option 1, joystick), drawn from the same 16x16 pixel pictograms the owner
picked from. Run: python tools/icons/make_icons.py
Writes tools/icons/output/achievements/*.png (512x512) and the Android
status-bar icon into android/app/src/main/res/drawable-*/ic_stat_notify.png."""
import math, os
from PIL import Image, ImageDraw

LCD, MID, DARK, INK = (0xab, 0xb1, 0x8c), (0x7e, 0x85, 0x62), (0x54, 0x5a, 0x41), (0x16, 0x17, 0x0f)
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

def pad(rows):
    return [(r + "." * 16)[:16] for r in rows] + ["." * 16] * (16 - len(rows))

PIC = {
    "trophy": pad(["................", "..############..", ".##+########+##.", "#.#+########+#.#", "#.#++######++#.#", "#.#++######++#.#",
                   ".##++######++##.", "..##+######+##..", "....########....", "......####......", ".......##.......", ".......##.......",
                   "......####......", "....########....", "....#++++++#....", "....########...."]),
    "bat": pad(["................", "...........##...", "..........####..", ".........####...", "........####....", ".......####.....",
                "......####......", ".....####.......", "....####........", "...###..........", "..##............", ".##......###....",
                "##......#####...", "#.......##o##...", "........#####...", ".........###...."]),
    "calendar": pad(["................", "....#.....#.....", "..############..", "..############..", "..#..........#..", "..#.......##.#..",
                     "..#......##..#..", "..#.#...##...#..", "..#.##.##....#..", "..#..###.....#..", "..#...#......#..", "..#..........#..",
                     "..############.."]),
    "flame": pad(["................", ".......#........", "......##........", "......###.......", ".....####.......", ".....#####..#...",
                  "....######.##...", "...#########....", "...##########...", "..###+#######...", "..##++++#####...", "..##+++++####...",
                  "..###++o++###...", "...##+ooo+##....", "....##+o+##.....", ".....#####......"]),
    "joystick": pad(["................", "......####......", ".....#++++#.....", ".....#++++#.....", "......####......", ".......##.......",
                     ".......##.......", ".......##.......", "...##########...", "..#++++++++++#..", "..#+#++++++#+#..", "..#++++++++++#..",
                     "...##########..."]),
    "tank": pad(["................", ".......##.......", ".......##.......", ".......##.......", "..##.######.##..", "..##.#++++#.##..",
                 "..##.#+##+#.##..", "..##.#+##+#.##..", "..##.#++++#.##..", "..##.######.##..", "..##........##.."]),
}
ball = []
for y in range(16):
    r = ""
    for x in range(16):
        d = math.hypot(x - 7.5, y - 7.5)
        centre = abs(x - 7.5) < 2.6 and abs(y - 7.5) < 2.6
        patch = any(math.hypot(x - px, y - py) < 1.6 for px, py in [(3, 4), (12, 4), (3, 11), (12, 11), (7.5, 1.5), (7.5, 14)])
        r += "." if d > 7.4 else "#" if d > 6.3 else "#" if centre or patch else "+"
    ball.append(r)
PIC["ball"] = ball
grid = [["."] * 16 for _ in range(16)]
for row in range(3):
    for col in range(4):
        for y in range(3):
            for x in range(3):
                grid[2 + row * 4 + y][1 + col * 4 + x] = "+" if (row + col) % 2 else "#"
PIC["grid"] = ["".join(r) for r in grid]

ACH = [("cup-winner", "trophy"), ("century", "bat"), ("hat-trick", "ball"), ("daily-player", "calendar"),
       ("week-streak", "flame"), ("all-rounder", "grid"), ("regular", "joystick"), ("tank-commander", "tank")]

def draw_pic(d, rows, ox, oy, s, colors):
    for j, r in enumerate(rows):
        for i, ch in enumerate(r):
            c = colors.get(ch)
            if c:
                d.rectangle([ox + i * s, oy + j * s, ox + i * s + s - 1, oy + j * s + s - 1], fill=c)

def style_b(pic):
    im = Image.new("RGB", (512, 512), INK)
    d = ImageDraw.Draw(im)
    for px, py in [(24, 24), (472, 24), (24, 472), (472, 472)]:
        d.rectangle([px, py, px + 15, py + 15], fill=DARK)
    screen = Image.new("RGB", (512, 512), LCD)
    sd = ImageDraw.Draw(screen)
    shade = tuple(int(v * 0.94) for v in LCD)
    for i in range(0, 512, 16):
        sd.rectangle([i, 0, i + 1, 511], fill=shade)
        sd.rectangle([0, i, 511, i + 1], fill=shade)
    mask = Image.new("L", (512, 512), 0)
    ImageDraw.Draw(mask).ellipse([50, 50, 462, 462], fill=255)
    im.paste(screen, (0, 0), mask)
    d.ellipse([45, 45, 467, 467], outline=DARK, width=10)
    draw_pic(d, PIC[pic], 256 - 8 * 17, 256 - 8 * 17, 17, {"#": INK, "+": DARK, "o": LCD})
    return im

out = os.path.join(ROOT, "tools", "icons", "output", "achievements")
os.makedirs(out, exist_ok=True)
for name, pic in ACH:
    style_b(pic).save(os.path.join(out, f"{name}.png"))

# Notification icon: white joystick on transparent, 24dp with the 16-pixel
# picture centred, at every Android density.
joy = [r.replace("+", "#") for r in PIC["joystick"]]
for folder, scale in [("mdpi", 1), ("hdpi", 1.5), ("xhdpi", 2), ("xxhdpi", 3), ("xxxhdpi", 4)]:
    size = int(24 * scale)
    small = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    draw_pic(ImageDraw.Draw(small), joy, 0, 0, 1, {"#": (255, 255, 255, 255)})
    content = int(16 * scale)
    small = small.resize((content, content), Image.NEAREST)
    icon = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    icon.paste(small, ((size - content) // 2, (size - content) // 2), small)
    target = os.path.join(ROOT, "android", "app", "src", "main", "res", f"drawable-{folder}")
    os.makedirs(target, exist_ok=True)
    icon.save(os.path.join(target, "ic_stat_notify.png"))
print("done")
