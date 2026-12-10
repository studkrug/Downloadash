# Downloadash 2.1.0 beta 5

- Перед сохранением JPEG, WebP, GIF и BMP приложение проверяет структуру и декодирует изображение. Проверка охватывает кадры анимации. Остальные файлы из подборки продолжают сохраняться при ошибке одного изображения.
- Если FFmpeg обнаружил обрыв исходного MKV или WebM, конвертер сообщает об ошибке до сохранения результата. Очередь продолжает работу со следующим файлом.
- При загрузке обычного видео с известной длительностью программа сравнивает её с длительностью декодированного файла. Существенно укороченная загрузка получает статус ошибки. Учитываются округления, для прямых эфиров и отдельно выбранных фрагментов сверка с полной длительностью отключена.

## Downloadash 2.1.0 beta 5

- The image downloader validates and decodes JPEG, WebP, GIF and BMP files before saving them, including animation frames. A failed image does not interrupt the rest of the selection.
- When FFmpeg detects that an input MKV or WebM ends prematurely, the converter reports the error before saving the result and continues with the next item.
- The downloader checks decoded playback against the reported duration of on-demand videos, allowing for rounding. A substantially shorter file is reported as incomplete. Live streams and selected excerpts are excluded from this comparison.
