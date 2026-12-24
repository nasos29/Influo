#!/usr/bin/env python3
"""Unit tests for creator-media source ids and folder fallbacks."""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import host_creator_media as hcm  # noqa: E402


INF_ID = "11111111-2222-3333-4444-555555555555"


def _folder_for(url: str, kind: str = "portfolio") -> str:
    platform = hcm.detect_platform(url)
    norm = hcm.normalize_source_url(url)
    vid = hcm.effective_source_video_id(hcm.source_video_id(url, platform), norm)
    return hcm.folder_path(INF_ID, kind, platform, vid)


class SourceVideoIdTests(unittest.TestCase):
    def test_share_urls_give_distinct_ids(self) -> None:
        a = hcm.source_video_id("https://www.instagram.com/share/GJt6s3KnK", "instagram")
        b = hcm.source_video_id("https://www.instagram.com/share/HxF5Y9Azz", "instagram")
        self.assertEqual(a, "share-gjt6s3knk")
        self.assertEqual(b, "share-hxf5y9azz")
        self.assertNotEqual(a, b)

    def test_typed_share_urls_use_token_not_kind(self) -> None:
        cases = (
            ("https://www.instagram.com/share/reel/GJt6s3KnK", "share-gjt6s3knk"),
            ("https://www.instagram.com/share/reels/HxF5Y9Azz", "share-hxf5y9azz"),
            ("https://www.instagram.com/share/p/AbCdEfGhIjK", "share-abcdefghijk"),
            ("https://www.instagram.com/share/tv/Tok_en-99", "share-tok_en-99"),
        )
        for url, expected in cases:
            with self.subTest(url=url):
                vid = hcm.source_video_id(url, "instagram")
                self.assertEqual(vid, expected)
                self.assertNotEqual(vid, "share-reel")
                self.assertNotEqual(vid, "reel")

    def test_normal_reel_and_post_urls_unchanged(self) -> None:
        self.assertEqual(
            hcm.source_video_id("https://www.instagram.com/reel/AbCdEfGhIjK/", "instagram"),
            "abcdefghijk",
        )
        self.assertEqual(
            hcm.source_video_id("https://www.instagram.com/p/ShortCode1/", "instagram"),
            "shortcode1",
        )
        self.assertEqual(
            hcm.source_video_id("https://www.instagram.com/tv/TvCode99/", "instagram"),
            "tvcode99",
        )

    def test_urls_without_extractable_id_get_distinct_folders(self) -> None:
        url_a = "https://www.instagram.com/stories/creator_a/1111111111111111111/"
        url_b = "https://www.instagram.com/stories/creator_b/2222222222222222222/"
        self.assertIsNone(hcm.source_video_id(url_a, "instagram"))
        self.assertIsNone(hcm.source_video_id(url_b, "instagram"))

        folder_a = _folder_for(url_a)
        folder_b = _folder_for(url_b)
        self.assertNotEqual(folder_a, folder_b)
        self.assertNotIn("instagram-unknown", folder_a)
        self.assertNotIn("instagram-unknown", folder_b)
        self.assertRegex(folder_a, r"/portfolio/instagram-url-[0-9a-f]{12}/$")
        self.assertRegex(folder_b, r"/portfolio/instagram-url-[0-9a-f]{12}/$")

        vid_a = hcm.effective_source_video_id(None, hcm.normalize_source_url(url_a))
        vid_b = hcm.effective_source_video_id(None, hcm.normalize_source_url(url_b))
        self.assertNotEqual(
            hcm.safe_segment(f"portfolio-instagram-{vid_a}"),
            hcm.safe_segment(f"portfolio-instagram-{vid_b}"),
        )

    def test_real_ids_are_not_rewritten(self) -> None:
        url = "https://www.instagram.com/reel/AbCdEfGhIjK/"
        vid = hcm.source_video_id(url, "instagram")
        self.assertEqual(
            hcm.effective_source_video_id(vid, hcm.normalize_source_url(url)),
            "abcdefghijk",
        )
        self.assertTrue(_folder_for(url).endswith("/portfolio/instagram-abcdefghijk/"))

    def test_collab_folder_naming_unchanged(self) -> None:
        self.assertEqual(
            hcm.folder_path(INF_ID, "collab", "instagram", None, "prop-1-post"),
            f"creators/{INF_ID}/collabs/prop-1-post/",
        )


if __name__ == "__main__":
    unittest.main()
