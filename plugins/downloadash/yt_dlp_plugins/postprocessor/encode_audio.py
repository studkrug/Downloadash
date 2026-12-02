"""Encode an explicitly requested output bitrate inside Downloadash's private staging directory."""
import os
from pathlib import Path

from yt_dlp.postprocessor.ffmpeg import FFmpegPostProcessor
from yt_dlp.utils import PostProcessingError


class DownloadashEncodeAudioPP(FFmpegPostProcessor):
    def __init__(self, downloader, extension, bitrate):
        super().__init__(downloader)
        if extension not in ('mp3', 'm4a') or bitrate not in ('128', '192', '256', '320'):
            raise PostProcessingError('Unsupported audio encoding')
        self.extension = extension
        self.bitrate = bitrate

    def run(self, info):
        source = Path(info['filepath'])
        target = source.with_suffix('.' + self.extension)
        # A source may already be MP3 or AAC. Encode once even for a matching codec.
        temp = target.with_name(target.stem + '.encoding.' + self.extension)
        codec = 'libmp3lame' if self.extension == 'mp3' else 'aac'
        if not self.get_audio_codec(str(source)):
            raise PostProcessingError('WARNING: unable to obtain file audio codec with ffprobe')
        try:
            self.run_ffmpeg(str(source), str(temp), ['-map', '0:a:0', '-vn', '-c:a', codec, '-b:a', self.bitrate + 'k'])
            os.replace(temp, target)
        finally:
            temp.unlink(missing_ok=True)
        info.update(filepath=str(target), ext=self.extension)
        return ([] if target == source else [str(source)]), info
