"""Gera ícones do launcher e da notificação a partir de resources/icon.png."""
import os
from PIL import Image, ImageDraw

DARK = (16, 24, 43)
RES = 'android/app/src/main/res'
SRC = 'resources/icon.png'


def main():
    im = Image.open(SRC).convert('RGB')
    if im.size != (512, 512):
        im = im.resize((512, 512), Image.LANCZOS)

    launcher = {
        'mipmap-mdpi': 48,
        'mipmap-hdpi': 72,
        'mipmap-xhdpi': 96,
        'mipmap-xxhdpi': 144,
        'mipmap-xxxhdpi': 192,
    }
    foreground = {
        'mipmap-mdpi': 108,
        'mipmap-hdpi': 162,
        'mipmap-xhdpi': 216,
        'mipmap-xxhdpi': 324,
        'mipmap-xxxhdpi': 432,
    }
    for dirname, size in launcher.items():
        os.makedirs(os.path.join(RES, dirname), exist_ok=True)
        icon = im.resize((size, size), Image.LANCZOS)
        icon.save(os.path.join(RES, dirname, 'ic_launcher.png'))
        icon.save(os.path.join(RES, dirname, 'ic_launcher_round.png'))
    for dirname, size in foreground.items():
        os.makedirs(os.path.join(RES, dirname), exist_ok=True)
        im.resize((size, size), Image.LANCZOS).save(
            os.path.join(RES, dirname, 'ic_launcher_foreground.png'))
        Image.new('RGB', (size, size), DARK).save(
            os.path.join(RES, dirname, 'ic_launcher_background.png'))

    # Ícone monocromático simples para a barra de status.
    drawable = os.path.join(RES, 'drawable-nodpi')
    os.makedirs(drawable, exist_ok=True)
    bell = Image.new('RGBA', (96, 96), (0, 0, 0, 0))
    draw = ImageDraw.Draw(bell)
    draw.ellipse((39, 7, 57, 25), fill=(255, 255, 255, 255))
    draw.pieslice((18, 18, 78, 78), 180, 360, fill=(255, 255, 255, 255))
    draw.rectangle((18, 47, 78, 70), fill=(255, 255, 255, 255))
    draw.rounded_rectangle((12, 66, 84, 76), radius=5, fill=(255, 255, 255, 255))
    draw.ellipse((40, 78, 56, 94), fill=(255, 255, 255, 255))
    bell.save(os.path.join(drawable, 'ic_stat_lembra.png'))
    print('Ícones gerados em ' + RES)


if __name__ == '__main__':
    main()
