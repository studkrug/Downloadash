# Downloadash 2.1.0 beta 4

- После загрузки видео и звука карточка показывает «Проверяем файл…». Статус «Скачано» появляется после проверки основной видео- и аудиодорожки до конца.
- При сохранении PNG программа проверяет целостность файла и декодирует изображение. Повреждённый PNG попадает в число ошибок, остальные изображения из подборки продолжают сохраняться.
- Конвертер сверяет содержимое файла с исходной загрузкой по SHA-256. Если файл перемещён, нажмите «Указать файл». Для записей предыдущих версий достаточно один раз выбрать оригинал.

## Downloadash 2.1.0 beta 4

- Completed transfers show “Verifying file…” while the primary video and audio streams are decoded through the end of the file.
- The image downloader validates and decodes PNG files before saving them. A damaged PNG is reported as failed while the rest of the batch continues.
- The converter verifies source files against their original SHA-256 digest. Use Locate file after moving a download. For entries from earlier versions, select the original file once.
