"""Exercise the permission filter without contacting TikTok or downloading a file."""
import runpy
import sys
import unittest
from pathlib import Path
from types import ModuleType
from unittest.mock import patch


class UpstreamFormats:
    def _extract_web_formats(self, post):
        return post['test_formats']

    def _proto_relative_url(self, url):
        return 'https:' + url if url.startswith('//') else url


class ExtractorError(Exception):
    def __init__(self, message, **kwargs):
        super().__init__(message)


class PermissionsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        root = Path(__file__).resolve().parent
        names = ('yt_dlp', 'yt_dlp.extractor', 'yt_dlp.extractor.tiktok', 'yt_dlp.utils')
        modules = {name: ModuleType(name) for name in names}
        modules['yt_dlp.extractor.tiktok'].TikTokIE = UpstreamFormats
        modules['yt_dlp.utils'].ExtractorError = ExtractorError
        with patch.dict(sys.modules, modules):
            cls.extractor = runpy.run_path(str(root / 'plugins/downloadash/yt_dlp_plugins/extractor/permitted_tiktok.py'))['DownloadashTikTokIE']()

    def setUp(self):
        self.post = dict(author={'downloadSetting': 0}, video={'downloadAddr': 'https://example.invalid/save'},
                         test_formats=[dict(format_id='play', url='https://example.invalid/play', ext='mp4'),
                                       dict(format_id='download', url='https://example.invalid/save', ext='mp4')])

    def test_only_native_save_file(self):
        files = self.extractor._extract_web_formats(self.post)
        self.assertEqual([(f['format_id'], f['url']) for f in files], [('downloadash-save', self.post['video']['downloadAddr'])])

    def test_denial_wins_even_when_the_file_is_listed(self):
        for key, value in [('author', {'downloadSetting': 3}), ('item_control', {'can_download': 0}),
                           ('videoControl', {'preventDownload': True})]:
            with self.subTest(key=key), self.assertRaisesRegex(ExtractorError, 'TT_DISABLED'):
                self.extractor._extract_web_formats({**self.post, key: value})

    def test_private_post_or_author_wins_over_a_listed_save_file_and_disabled_setting(self):
        for fields in [{'privateItem': True}, {'author': {'privateAccount': True, 'downloadSetting': 0}},
                       {'privateItem': True, 'videoControl': {'preventDownload': True}}, {'privateItem': 1, 'author': None},
                       {'author': {'privateAccount': 1, 'downloadSetting': 3}}]:
            with self.subTest(fields=fields), self.assertRaisesRegex(ExtractorError, 'TT_PRIVATE'):
                self.extractor._extract_web_formats({**self.post, **fields})

    def test_unrecognized_privacy_flag_cannot_authorize_or_declare_a_private_post(self):
        with self.assertRaisesRegex(ExtractorError, 'TT_UNVERIFIED'):
            self.extractor._extract_web_formats({**self.post, 'privateItem': 'unknown'})

    def test_unknown_or_absent_permission_and_conflicting_format(self):
        for key, value, reason in [('author', {}, 'UNVERIFIED'), ('author', {'downloadSetting': 77}, 'UNVERIFIED'),
                                   ('video', {}, 'NO_FILE'), ('video', {'downloadAddr': 'https://example.invalid/other'}, 'NO_FILE')]:
            with self.subTest(key=key), self.assertRaisesRegex(ExtractorError, reason):
                self.extractor._extract_web_formats({**self.post, key: value})


if __name__ == '__main__':
    unittest.main()
