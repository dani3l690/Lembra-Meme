"""Adiciona permissões de notificação/alarme ao AndroidManifest gerado pelo Capacitor."""
from pathlib import Path

manifest = Path('android/app/src/main/AndroidManifest.xml')
text = manifest.read_text(encoding='utf-8')
permissions = [
    'android.permission.POST_NOTIFICATIONS',
    'android.permission.RECEIVE_BOOT_COMPLETED',
    'android.permission.WAKE_LOCK',
    'android.permission.SCHEDULE_EXACT_ALARM',
    'android.permission.USE_EXACT_ALARM',
]
for permission in permissions:
    if permission not in text:
        tag = f'    <uses-permission android:name="{permission}" />\n'
        text = text.replace('    <application', tag + '    <application', 1)
manifest.write_text(text, encoding='utf-8')
print('Permissões de notificação e alarme aplicadas.')

# Mantém a versão do APK gerado no CI alinhada à atualização 1.1.0.
gradle = Path('android/app/build.gradle')
if gradle.exists():
    gradle_text = gradle.read_text(encoding='utf-8')
    gradle_text = gradle_text.replace('versionCode 1', 'versionCode 2')
    gradle_text = gradle_text.replace('versionName "1.0"', 'versionName "1.1"')
    gradle.write_text(gradle_text, encoding='utf-8')
    print('Versão Android 1.1 (código 2) aplicada.')
