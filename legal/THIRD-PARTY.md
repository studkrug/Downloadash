# Сторонние компоненты

Downloadash использует следующие открытые инструменты. Полные тексты лицензий доступны по ссылкам ниже — здесь не воспроизводятся дословно, только атрибуция.

## yt-dlp
Инструмент для загрузки видео, используется как основной движок скачивания.
- Лицензия: Unlicense (общественное достояние), с отдельными компонентами под MIT/ISC
- Источник: https://github.com/yt-dlp/yt-dlp
- Текст лицензии: https://github.com/yt-dlp/yt-dlp/blob/master/LICENSE

## FFmpeg
Используется для обработки и конвертации видео/аудио. Вызывается как отдельный процесс, без линковки с кодом приложения.
- Лицензия: **GPL v3 или новее**. Поставляемая сборка собрана с флагами `--enable-gpl`, `--enable-libx264`, `--enable-libx265` и `--enable-version3`: кодеки libx264/libx265 распространяются под GPL и требуют GPL-лицензирования всего бинарника, а `--enable-version3` поднимает результат до GPL v3. Флаг `--enable-nonfree` не используется, поэтому сборка распространяема.
- Используемая сборка: `ffmpeg 8.1-essentials_build` от gyan.dev — https://www.gyan.dev/ffmpeg/builds/
- Исходный код сборки: https://github.com/GyanD/codexffmpeg (там же публикуются исходники и скрипты сборки для каждого релиза)
- Апстрим: https://ffmpeg.org
- Текст лицензии: https://ffmpeg.org/legal.html и https://www.gnu.org/licenses/gpl-3.0.html

## Deno
JavaScript-рантайм, используется yt-dlp для части YouTube-экстракторов.
- Лицензия: MIT
- Источник: https://github.com/denoland/deno
- Текст лицензии: https://github.com/denoland/deno/blob/main/LICENSE.md

## Electron
Фреймворк, на котором построено приложение.
- Лицензия: MIT (основные компоненты); отдельные части ядра Chromium/Node.js — под BSD, LGPL и другими лицензиями
- Источник: https://github.com/electron/electron
- Текст лицензии: https://github.com/electron/electron/blob/main/LICENSE

---

Downloadash не модифицирует исходный код перечисленных инструментов — используются официальные бинарные сборки/пакеты без изменений.
