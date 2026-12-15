import os
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from app import create_app, parse_user_agent, resolve_database_path


class UrlShortenerTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmpdir.name) / "test_analytics.db"
        self.app = create_app(
            {
                "TESTING": True,
                "DATABASE": str(self.db_path),
                "VISITOR_HASH_SALT": "test-salt",
            }
        )
        self.client = self.app.test_client()

    def tearDown(self) -> None:
        self._tmpdir.cleanup()

    def test_home_page_and_static_assets_render(self) -> None:
        with self.client.get("/") as res:
            self.assertEqual(res.status_code, 200)
            self.assertIn(b"LinkPulse", res.data)
            self.assertIn(b'href="style.css"', res.data)
            self.assertIn(b'src="script.js"', res.data)

        with self.client.get("/style.css") as css_res:
            self.assertEqual(css_res.status_code, 200)
            self.assertIn(b"--accent:", css_res.data)

        with self.client.get("/script.js") as js_res:
            self.assertEqual(js_res.status_code, 200)
            self.assertIn(b"loadRecentLinks", js_res.data)

        self.assertEqual(self.client.get("/app.py").status_code, 404)
        self.assertEqual(self.client.get("/linkpulse.db").status_code, 404)

    def test_shorten_rejects_invalid_url(self) -> None:
        res = self.client.post("/shorten", json={"url": "ftp://example.com"})
        self.assertEqual(res.status_code, 400)

    def test_end_to_end_shorten_track_307_and_check(self) -> None:
        create_res = self.client.post(
            "/shorten", json={"url": "https://example.com/docs"}
        )
        self.assertEqual(create_res.status_code, 201)
        created = create_res.get_json()
        code = created["short_code"]
        self.assertEqual(created["original_url"], "https://example.com/docs")

        ua_chrome = (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36"
        )
        for _ in range(2):
            r1 = self.client.get(
                f"/{code}",
                headers={"User-Agent": ua_chrome, "X-Forwarded-For": "203.0.113.10"},
            )
            self.assertEqual(r1.status_code, 307)
            self.assertEqual(r1.headers["Location"], "https://example.com/docs")
            self.assertIn("no-store", r1.headers.get("Cache-Control", ""))

        ua_firefox = (
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:121.0) "
            "Gecko/20100101 Firefox/121.0"
        )
        r2 = self.client.get(
            f"/{code}",
            headers={
                "User-Agent": ua_firefox,
                "X-Forwarded-For": "203.0.113.99",
                "Referer": "https://news.ycombinator.com/",
            },
        )
        self.assertEqual(r2.status_code, 307)

        check_res = self.client.post(
            "/check", json={"short_url": created["short_url"]}
        )
        self.assertEqual(check_res.status_code, 200)
        stats = check_res.get_json()
        self.assertEqual(stats["total_clicks"], 3)
        self.assertEqual(stats["unique_visitors"], 2)
        self.assertEqual(len(stats["clicks"]), 3)
        self.assertEqual(stats["clicks"][0]["browser"], "Firefox")
        self.assertEqual(stats["clicks"][0]["os"], "macOS")
        self.assertEqual(
            stats["clicks"][0]["referrer"], "https://news.ycombinator.com/"
        )

        # Verify raw IP is never stored in SQLite
        conn = sqlite3.connect(self.db_path)
        raw_rows = conn.execute("SELECT visitor_hash, user_agent FROM clicks").fetchall()
        conn.close()
        for visitor_hash, _ua in raw_rows:
            self.assertNotIn("203.0.113.", visitor_hash)
            self.assertEqual(len(visitor_hash), 16)

    def test_custom_code_conflict_and_reserved(self) -> None:
        res = self.client.post(
            "/shorten", json={"url": "https://example.com", "custom_code": "my-link"}
        )
        self.assertEqual(res.status_code, 201)

        dup = self.client.post(
            "/shorten",
            json={"url": "https://example.com/2", "custom_code": "my-link"},
        )
        self.assertEqual(dup.status_code, 409)

        reserved = self.client.post(
            "/shorten", json={"url": "https://example.com", "custom_code": "shorten"}
        )
        self.assertEqual(reserved.status_code, 400)

    def test_unknown_code_returns_404(self) -> None:
        self.assertEqual(self.client.get("/doesnotexist").status_code, 404)
        self.assertEqual(
            self.client.post("/check", json={"code": "doesnotexist"}).status_code, 404
        )

    def test_list_links_endpoint(self) -> None:
        self.client.post("/shorten", json={"url": "https://example.com/a", "custom_code": "alpha1"})
        self.client.get("/alpha1", headers={"User-Agent": "curl/8.4.0"})
        res = self.client.get("/api/links")
        self.assertEqual(res.status_code, 200)
        links = res.get_json()["links"]
        self.assertEqual(len(links), 1)
        self.assertEqual(links[0]["short_code"], "alpha1")
        self.assertEqual(links[0]["total_clicks"], 1)
        self.assertEqual(links[0]["unique_visitors"], 1)

    def test_parse_user_agent(self) -> None:
        self.assertEqual(parse_user_agent("curl/8.4.0"), ("curl", "Other"))
        self.assertEqual(
            parse_user_agent("Mozilla/5.0 (Windows NT 10.0) Edg/120.0.0.0"),
            ("Edge", "Windows"),
        )

    def test_vercel_database_fallback_copies_seed_and_allows_writes(self) -> None:
        with tempfile.TemporaryDirectory() as fake_tmp:
            with (
                mock.patch.dict(os.environ, {"VERCEL": "1"}, clear=False),
                mock.patch.object(tempfile, "gettempdir", return_value=fake_tmp),
            ):
                resolved = Path(resolve_database_path())
                self.assertEqual(resolved, Path(fake_tmp) / "linkpulse.db")
                self.assertTrue(resolved.exists())

                vercel_app = create_app({"TESTING": True})
                with vercel_app.test_client() as vc:
                    list_res = vc.get("/api/links")
                    self.assertEqual(list_res.status_code, 200)
                    self.assertGreaterEqual(len(list_res.get_json()["links"]), 1)

                    create_res = vc.post(
                        "/shorten", json={"url": "https://example.com/vercel-test"}
                    )
                    self.assertEqual(create_res.status_code, 201)
                    code = create_res.get_json()["short_code"]
                    self.assertEqual(vc.get(f"/{code}").status_code, 307)


if __name__ == "__main__":
    unittest.main()
