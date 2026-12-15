# LinkPulse — URL Shortener & Click Analytics

A client-server Flask + SQLite URL shortener that acts as a privacy-friendly analytics checkpoint for every shortened link.

## Architecture

- `index.html` — Frontend structure and UI layout
- `style.css` — Styling and theme rules
- `script.js` — Client-side interactivity and `fetch()` API communication
- `app.py` — Flask backend, SQLite setup, URL shortening, HTTP 307 redirects, and analytics API
- `linkpulse.db` — SQLite database storing `links` and `clicks`

## Features

- **`POST /shorten`** — Validates `http://` or `https://` URLs, generates a unique 6-character Base62 code (or accepts an optional custom code), and persists it in SQLite (`links`).
- **`GET /<code>`** — Logs each click in SQLite (`clicks`) with a hashed visitor fingerprint (`SHA-256(salt | IP | User-Agent)`), parsed browser/OS, referrer, and UTC timestamp before returning an **HTTP 307 Temporary Redirect** with `Cache-Control: no-store`.
- **`POST /check`** — Accepts a short URL or code and returns `total_clicks`, `unique_visitors`, and chronological click logs.
- **`GET /api/links`** — Lists recent shortened links and summary metrics for the dashboard.
- **`GET /`** — Serves `index.html`, `style.css`, and `script.js` for the browser dashboard.

## Quick Start

```powershell
cd url_shortener
python app.py
```

Then open `http://127.0.0.1:5000` in your browser.

## Run Tests

```powershell
cd url_shortener
python -m unittest discover -s tests -v
```
