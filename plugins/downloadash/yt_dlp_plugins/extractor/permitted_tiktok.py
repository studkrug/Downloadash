"""Offer only TikTok's own save file when public post data permits saving."""
from yt_dlp.extractor.tiktok import TikTokIE
from yt_dlp.utils import ExtractorError


class DownloadashTikTokIE(TikTokIE):
    IE_NAME = 'DownloadashTikTok'

    def _extract_web_formats(self, post):
        author = post.get('author')
        privacy = [post.get('privateItem', False)]
        if isinstance(author, dict):
            privacy.append(author.get('privateAccount', False))
        if any(type(flag) in (bool, int) and flag == 1 for flag in privacy):
            raise ExtractorError('DOWNLOADASH_TT_PRIVATE', expected=True)
        if not isinstance(author, dict) or any(type(flag) not in (bool, int) or flag != 0 for flag in privacy):
            raise ExtractorError('DOWNLOADASH_TT_UNVERIFIED', expected=True)
        setting = author.get('downloadSetting')
        controls = [post.get(key) or {} for key in ('item_control', 'video_control', 'videoControl')]
        for control in controls:
            if not isinstance(control, dict):
                raise ExtractorError('DOWNLOADASH_TT_UNVERIFIED', expected=True)
            for key, permitted in (('allow_download', 1), ('allowDownload', 1), ('can_download', 1),
                                   ('canDownload', 1), ('prevent_download', 0), ('preventDownload', 0)):
                if key not in control:
                    continue
                flag = control[key]
                if flag not in (0, 1):
                    raise ExtractorError('DOWNLOADASH_TT_UNVERIFIED', expected=True)
                if flag != permitted:
                    raise ExtractorError('DOWNLOADASH_TT_DISABLED', expected=True)
        if type(setting) is int and setting == 3:
            raise ExtractorError('DOWNLOADASH_TT_DISABLED', expected=True)
        # Unknown or changed settings cannot authorize a playback stream as a download.
        if type(setting) is not int or setting != 0:
            raise ExtractorError('DOWNLOADASH_TT_UNVERIFIED', expected=True)
        video = post.get('video') or {}
        if not isinstance(video, dict):
            raise ExtractorError('DOWNLOADASH_TT_UNVERIFIED', expected=True)
        download = video.get('download') or {}
        addresses = [video.get('downloadAddr'), download.get('url') if isinstance(download, dict) else None]
        official = {self._proto_relative_url(url) for url in addresses if isinstance(url, str) and url}
        if not official:
            raise ExtractorError('DOWNLOADASH_TT_NO_FILE', expected=True)
        for fmt in super()._extract_web_formats(post):
            if (fmt.get('url') in official and fmt.get('format_id') == 'download'
                    and fmt.get('ext') == 'mp4' and not fmt.get('has_drm')):
                return [{**fmt, 'format_id': 'downloadash-save'}]
        raise ExtractorError('DOWNLOADASH_TT_NO_FILE', expected=True)
