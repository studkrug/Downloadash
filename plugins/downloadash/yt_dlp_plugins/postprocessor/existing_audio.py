"""Look up an earlier audio output using yt-dlp's resolved, sanitized filename."""
import json
import os
import stat

from yt_dlp.postprocessor.common import PostProcessor
from yt_dlp.utils import DownloadCancelled


class DownloadashExistingAudioPP(PostProcessor):
    def __init__(self, downloader, extension):
        super().__init__(downloader)
        self.extension = extension

    def run(self, info):
        directory = os.environ.get('DOWNLOADASH_AUDIO_DESTINATION')
        if not directory or self.extension not in ('mp3', 'm4a', 'wav'):
            return [], info
        filename = self._downloader.prepare_filename(info)
        if filename:
            stem = os.path.splitext(os.path.basename(filename))[0]
            name = stem + '.' + self.extension
            try:
                entry = os.stat(os.path.join(directory, name), follow_symlinks=False)
            except OSError:
                return [], info
            if stat.S_ISREG(entry.st_mode):
                # Downloadash validates this local file before registering any success.
                self._downloader.to_stdout('DOWNLOADASH_EXISTING_AUDIO ' + json.dumps({
                    'name': name, 'title': info.get('title'),
                }))
                raise DownloadCancelled()
        return [], info
