# Downloadash 2.1.0 beta 2

- При сохранении MP4 в MKV с исходными параметрами встроенные субтитры MOV Text переходят в SubRip. Видео, звук и совместимые дорожки субтитров копируются без перекодирования.
- Конвертер определяет тип OGG по дорожкам. Для ролика доступны видеоформаты, для песни — аудиоформаты. Обложка альбома учитывается как обложка.
- При конвертации FFmpeg работает с пониженным приоритетом, чтобы больше процессорного времени оставалось для параллельной загрузки.

## Downloadash 2.1.0 beta 2

- Saving MP4 to MKV with the original settings converts embedded MOV Text subtitles to SubRip and copies video, audio and compatible subtitle tracks.
- The converter checks OGG tracks to offer video formats for movies and audio formats for songs. Embedded album art is recognized as a cover image.
- FFmpeg uses a lower scheduling priority during conversion to give concurrent downloads more CPU time when needed.
