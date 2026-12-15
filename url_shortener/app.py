import hashlib
import os
import re
import secrets
import shutil
import sqlite3
import string
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse

from flask import Flask, Response, g, jsonify, redirect, request, send_from_directory

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_DB_PATH = BASE_DIR / "linkpulse.db"
BASE62_ALPHABET = string.ascii_letters + string.digits
SHORT_CODE_LENGTH = 6
RESERVED_CODES = {
    "shorten",
    "check",
    "api",
    "health",
    "static",
    "index.html",
    "style.css",
    "script.js",
    "favicon.ico",
}
CUSTOM_CODE_PATTERN = re.compile(r"^[A-Za-z0-9_-]{3,32}$")

BROWSER_RULES = (
    ("Edg/", "Edge"),
    ("Edge/", "Edge"),
    ("OPR/", "Opera"),
    ("Opera", "Opera"),
    ("Chrome/", "Chrome"),
    ("CriOS/", "Chrome"),
    ("Firefox/", "Firefox"),
    ("FxiOS/", "Firefox"),
    ("Safari/", "Safari"),
    ("curl/", "curl"),
    ("python-requests/", "Python Requests"),
    ("Python-urllib/", "Python urllib"),
    ("PostmanRuntime/", "Postman"),
)

OS_RULES = (
    ("Windows", "Windows"),
    ("iPhone", "iOS"),
    ("iPad", "iOS"),
    ("Android", "Android"),
    ("Mac OS X", "macOS"),
    ("Macintosh", "macOS"),
    ("Linux", "Linux"),
)


def utc_now_iso() -> str:
    """Return the current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def is_valid_http_url(raw_url: str) -> bool:
    """Validate that a URL uses http/https and includes a network location."""
    if not isinstance(raw_url, str):
        return False
    candidate = raw_url.strip()
    if not candidate or len(candidate) > 2048:
        return False
    parsed = urlparse(candidate)
    return parsed.scheme in {"http", "https"} and bool(parsed.netloc)


def parse_user_agent(user_agent: str) -> tuple[str, str]:
    """Extract readable browser and OS labels from a User-Agent string."""
    ua = user_agent or ""
    browser = next((label for token, label in BROWSER_RULES if token in ua), "Other")
    if browser == "Other" and not ua.strip():
        browser = "Unknown"

    operating_system = next((label for token, label in OS_RULES if token in ua), "Other")
    if operating_system == "Other" and not ua.strip():
        operating_system = "Unknown"

    return browser, operating_system


def extract_short_code(value: str) -> str:
    """Extract a short code from a full URL, path, or bare code string."""
    cleaned = (value or "").strip()
    if not cleaned:
        return ""
    if "://" in cleaned:
        parsed = urlparse(cleaned)
        path_parts = [part for part in parsed.path.split("/") if part]
        return path_parts[-1] if path_parts else ""
    return cleaned.strip("/").split("/")[-1]


def compute_visitor_hash(ip_address: str, user_agent: str, salt: str) -> str:
    """Compute a privacy-preserving SHA-256 fingerprint without storing raw IPs."""
    payload = f"{salt}|{ip_address.strip()}|{user_agent.strip()}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()[:16]


def get_client_ip() -> str:
    """Resolve the caller's IP address, respecting X-Forwarded-For when present."""
    forwarded = request.headers.get("X-Forwarded-For", "").strip()
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.remote_addr or "unknown"


def resolve_database_path() -> str:
    """Return a writable SQLite path, copying seeded data to temp storage on read-only hosts."""
    configured = os.environ.get("DATABASE_PATH", "").strip()
    if configured:
        return configured

    if os.environ.get("VERCEL") or not os.access(BASE_DIR, os.W_OK):
        tmp_db = Path(tempfile.gettempdir()) / "linkpulse.db"
        if DEFAULT_DB_PATH.exists() and not tmp_db.exists():
            shutil.copy2(DEFAULT_DB_PATH, tmp_db)
        return str(tmp_db)

    return str(DEFAULT_DB_PATH)


def create_app(test_config: dict | None = None) -> Flask:
    """Application factory for the URL Shortener & Click Analytics service."""
    app = Flask(__name__)
    db_path = (
        test_config["DATABASE"]
        if test_config and "DATABASE" in test_config
        else resolve_database_path()
    )
    app.config.from_mapping(
        DATABASE=db_path,
        VISITOR_HASH_SALT=os.environ.get("VISITOR_HASH_SALT", "harrington-url-analytics"),
    )
    if test_config:
        app.config.update(test_config)

    def get_db() -> sqlite3.Connection:
        if "db" not in g:
            conn = sqlite3.connect(app.config["DATABASE"])
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA foreign_keys = ON;")
            g.db = conn
        return g.db

    @app.teardown_appcontext
    def close_db(_exc: BaseException | None) -> None:
        conn = g.pop("db", None)
        if conn is not None:
            conn.close()

    def init_db() -> None:
        conn = get_db()
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS links (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                short_code TEXT NOT NULL UNIQUE,
                original_url TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS clicks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                link_id INTEGER NOT NULL,
                visitor_hash TEXT NOT NULL,
                user_agent TEXT NOT NULL,
                browser TEXT NOT NULL,
                os TEXT NOT NULL,
                referrer TEXT NOT NULL,
                clicked_at TEXT NOT NULL,
                FOREIGN KEY (link_id) REFERENCES links (id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_links_short_code ON links (short_code);
            CREATE INDEX IF NOT EXISTS idx_clicks_link_id ON clicks (link_id);
            """
        )
        conn.commit()

    def generate_unique_code(conn: sqlite3.Connection) -> str:
        for _ in range(20):
            code = "".join(secrets.choice(BASE62_ALPHABET) for _ in range(SHORT_CODE_LENGTH))
            if code.lower() in RESERVED_CODES:
                continue
            existing = conn.execute(
                "SELECT 1 FROM links WHERE short_code = ?", (code,)
            ).fetchone()
            if existing is None:
                return code
        raise RuntimeError("Failed to generate a unique short code.")

    with app.app_context():
        init_db()

    @app.before_request
    def handle_cors_preflight():
        if request.method == "OPTIONS":
            return Response(status=204)
        return None

    @app.after_request
    def add_cors_headers(response: Response) -> Response:
        if request.path in {"/shorten", "/check", "/api/links", "/health"}:
            response.headers["Access-Control-Allow-Origin"] = "*"
            response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
            response.headers["Access-Control-Allow-Headers"] = "Content-Type"
        return response

    @app.errorhandler(500)
    def handle_server_error(_err: Exception):
        return jsonify({"error": "Internal server error."}), 500

    @app.get("/")
    def index():
        return send_from_directory(BASE_DIR, "index.html")

    @app.get("/style.css")
    def stylesheet():
        return send_from_directory(BASE_DIR, "style.css")

    @app.get("/script.js")
    def script():
        return send_from_directory(BASE_DIR, "script.js")

    @app.get("/health")
    def health():
        return jsonify({"status": "ok"}), 200

    @app.get("/api/links")
    def list_links():
        conn = get_db()
        rows = conn.execute(
            """
            SELECT
                l.short_code,
                l.original_url,
                l.created_at,
                COUNT(c.id) AS total_clicks,
                COUNT(DISTINCT c.visitor_hash) AS unique_visitors
            FROM links l
            LEFT JOIN clicks c ON c.link_id = l.id
            GROUP BY l.id
            ORDER BY l.id DESC
            LIMIT 25
            """
        ).fetchall()
        base_url = request.host_url.rstrip("/")
        items = [
            {
                "short_code": row["short_code"],
                "short_url": f"{base_url}/{row['short_code']}",
                "original_url": row["original_url"],
                "created_at": row["created_at"],
                "total_clicks": row["total_clicks"],
                "unique_visitors": row["unique_visitors"],
            }
            for row in rows
        ]
        return jsonify({"links": items}), 200

    @app.post("/shorten")
    def shorten_url():
        payload = request.get_json(silent=True) or {}
        raw_url = (payload.get("url") or "").strip()
        custom_code = (payload.get("custom_code") or "").strip()

        if not is_valid_http_url(raw_url):
            return (
                jsonify(
                    {
                        "error": "Please provide a valid URL starting with http:// or https://."
                    }
                ),
                400,
            )

        conn = get_db()
        if custom_code:
            if custom_code.lower() in RESERVED_CODES or not CUSTOM_CODE_PATTERN.match(
                custom_code
            ):
                return (
                    jsonify(
                        {
                            "error": (
                                "Custom code must be 3-32 characters using letters, "
                                "numbers, '-' or '_', and cannot be a reserved route."
                            )
                        }
                    ),
                    400,
                )
            existing = conn.execute(
                "SELECT 1 FROM links WHERE short_code = ?", (custom_code,)
            ).fetchone()
            if existing is not None:
                return jsonify({"error": "That custom short code is already taken."}), 409
            short_code = custom_code
        else:
            short_code = generate_unique_code(conn)

        created_at = utc_now_iso()
        conn.execute(
            "INSERT INTO links (short_code, original_url, created_at) VALUES (?, ?, ?)",
            (short_code, raw_url, created_at),
        )
        conn.commit()

        short_url = f"{request.host_url.rstrip('/')}/{short_code}"
        return (
            jsonify(
                {
                    "short_code": short_code,
                    "short_url": short_url,
                    "original_url": raw_url,
                    "created_at": created_at,
                }
            ),
            201,
        )

    @app.get("/<short_code>")
    def track_and_redirect(short_code: str):
        conn = get_db()
        link = conn.execute(
            "SELECT id, original_url FROM links WHERE short_code = ?", (short_code,)
        ).fetchone()
        if link is None:
            return jsonify({"error": "Short link not found."}), 404

        user_agent = request.headers.get("User-Agent", "").strip()
        referrer = request.headers.get("Referer", "").strip() or "Direct"
        client_ip = get_client_ip()
        visitor_hash = compute_visitor_hash(
            client_ip, user_agent, app.config["VISITOR_HASH_SALT"]
        )
        browser, operating_system = parse_user_agent(user_agent)

        conn.execute(
            """
            INSERT INTO clicks (
                link_id, visitor_hash, user_agent, browser, os, referrer, clicked_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                link["id"],
                visitor_hash,
                user_agent or "Unknown",
                browser,
                operating_system,
                referrer,
                utc_now_iso(),
            ),
        )
        conn.commit()

        response = redirect(link["original_url"], code=307)
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
        return response

    @app.post("/check")
    def check_analytics():
        payload = request.get_json(silent=True) or {}
        raw_target = payload.get("short_url") or payload.get("code") or ""
        short_code = extract_short_code(raw_target)

        if not short_code:
            return jsonify({"error": "Please provide a short URL or short code."}), 400

        conn = get_db()
        link = conn.execute(
            "SELECT id, short_code, original_url, created_at FROM links WHERE short_code = ?",
            (short_code,),
        ).fetchone()
        if link is None:
            return jsonify({"error": f"No link found for code '{short_code}'."}), 404

        summary = conn.execute(
            """
            SELECT
                COUNT(*) AS total_clicks,
                COUNT(DISTINCT visitor_hash) AS unique_visitors
            FROM clicks
            WHERE link_id = ?
            """,
            (link["id"],),
        ).fetchone()

        click_rows = conn.execute(
            """
            SELECT visitor_hash, browser, os, user_agent, referrer, clicked_at
            FROM clicks
            WHERE link_id = ?
            ORDER BY id DESC
            """,
            (link["id"],),
        ).fetchall()

        clicks = [
            {
                "visitor_hash": row["visitor_hash"],
                "browser": row["browser"],
                "os": row["os"],
                "user_agent": row["user_agent"],
                "referrer": row["referrer"],
                "clicked_at": row["clicked_at"],
            }
            for row in click_rows
        ]

        return (
            jsonify(
                {
                    "short_code": link["short_code"],
                    "short_url": f"{request.host_url.rstrip('/')}/{link['short_code']}",
                    "original_url": link["original_url"],
                    "created_at": link["created_at"],
                    "total_clicks": summary["total_clicks"],
                    "unique_visitors": summary["unique_visitors"],
                    "clicks": clicks,
                }
            ),
            200,
        )

    return app


app = create_app()

if __name__ == "__main__":
    app.run(debug=True, port=5000)
