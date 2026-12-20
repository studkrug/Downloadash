# Сторонние компоненты

Downloadash использует следующие открытые инструменты. Полные тексты лицензий доступны по ссылкам ниже — здесь не воспроизводятся дословно, только атрибуция.

## yt-dlp
Инструмент для загрузки видео, используется как основной движок скачивания.
- Исходный код yt-dlp распространяется под Unlicense. Для поставляемых исполняемых файлов, собранных с PyInstaller, проект указывает GPL v3 или новее. [Условия для готовых сборок](https://github.com/yt-dlp/yt-dlp#licensing)
- Источник: https://github.com/yt-dlp/yt-dlp
- Текст лицензии: https://github.com/yt-dlp/yt-dlp/blob/master/LICENSE

## FFmpeg
Используется для обработки и конвертации видео/аудио. Вызывается как отдельный процесс, без линковки с кодом приложения.
- Лицензия: **GPL v3 или новее**. Поставляемая сборка собрана с флагами `--enable-gpl`, `--enable-libx264`, `--enable-libx265` и `--enable-version3`: кодеки libx264/libx265 распространяются под GPL и требуют GPL-лицензирования всего бинарника, а `--enable-version3` поднимает результат до GPL v3. Флаг `--enable-nonfree` не используется, поэтому сборка распространяема.
- В Windows используется `ffmpeg 8.1-essentials_build` от gyan.dev. [Сборка](https://www.gyan.dev/ffmpeg/builds/) · [Исходники и скрипты сборки](https://github.com/GyanD/codexffmpeg)
- Для анализа локальных медиафайлов в Windows также поставляется ffprobe 9.0.2-full_build от gyan.dev. [Сборка и исходники](https://github.com/GyanD/codexffmpeg)
- В сборку для Apple Silicon входят ffmpeg и ffprobe из пакета Jellyfin FFmpeg 8.1.3-2 для macarm64. [Выпуск и исходники](https://github.com/jellyfin/jellyfin-ffmpeg/releases/tag/v8.1.3-2)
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

## Значок TikTok
Монохромный контур из коллекции [Simple Icons](https://github.com/simple-icons/simple-icons/blob/14.0.0/icons/tiktok.svg). Товарный знак принадлежит его владельцу.

## Разделение звука

ONNX Runtime 1.24.4. Copyright (c) Microsoft Corporation. MIT.
https://github.com/microsoft/onnxruntime/tree/v1.24.4
Лицензия и уведомления о зависимостях поставляются в resources/bin/sound.

SCNet и SCNet-large. Copyright (c) 2024 starrytong. MIT. Авторы сети — Tong и соавторы. Подтверждение условий для весов и экспорта в ONNX
https://github.com/starrytong/SCNet/issues/35
https://huggingface.co/audiojs/scnet
https://huggingface.co/audiojs/scnet-large

Mel-Band RoFormer. Веса Kimberley Jensen. MIT. Архитектура Wang и соавторов, реализация Phil Wang и Roman Solovyev. Конвертация в ONNX и упаковка параметров для перечисленных музыкальных моделей — audiojs.
https://huggingface.co/KimberleyJSN/melbandroformer
https://huggingface.co/audiojs/mel-roformer

MRX. Copyright (c) 2023 Mitsubishi Electric Research Laboratories (MERL). MIT. Экспорт — audiojs.
https://github.com/merlresearch/cocktail-fork-separation
https://huggingface.co/audiojs/mrx

BandIt v2 Multi, Karn N. Watcharasupat, Chih-Wei Wu, Iroro Orife. Веса и их преобразование в формат ONNX распространяются под Creative Commons Attribution-ShareAlike 4.0 International. Исходная реализация Apache-2.0. Файл checkpoint-multi конвертирован в ONNX проектом MediaDownloader без изменения весов. Downloadash использует этот экспорт без дополнительной модификации.
https://zenodo.org/records/12701995
https://github.com/xuankhanh/MediaDownloader/releases/tag/separator-models-v1
https://creativecommons.org/licenses/by-sa/4.0/

Опциональные компоненты NVIDIA CUDA и cuDNN для Windows загружаются из дистрибутивов NVIDIA на PyPI. Действуют лицензии NVIDIA.
https://docs.nvidia.com/cuda/eula/index.html
https://docs.nvidia.com/deeplearning/cudnn/latest/reference/eula.html

MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
