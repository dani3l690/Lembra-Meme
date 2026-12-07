"""Adiciona permissões de alarme exato ao AndroidManifest gerado pelo Capacitor."""
from pathlib import Path

manifest = Path('android/app/src/main/AndroidManifest.xml')
text = manifest.read_text(encoding='utf-8')
permissions = [
    'android.permission.SCHEDULE_EXACT_ALARM',
    'android.permission.USE_EXACT_ALARM',
]
for permission in permissions:
    if permission not in text:
        tag = f'    <uses-permission android:name="{permission}" />\n'
        text = text.replace('    <application', tag + '    <application', 1)
manifest.write_text(text, encoding='utf-8')
print('Permissões de alarme exato aplicadas.')
