"""Visitor tracking and admin logs for Gramps Web (Rodzina Jarząbów).

Tracks visitors' IP, User-Agent, referer, path, device type, and browser.
Provides protected API endpoints for viewing and clearing logs, accessible
strictly and exclusively to site administrator 'matman' (role 5).
"""

import datetime
import ipaddress
import os
import sqlite3
from flask import Blueprint, request, jsonify, g

VISITORS_DB_PATH = os.environ.get(
    "VISITORS_DB_PATH", "/srv/data/private/familytree/data/visitors.sqlite"
)
USERS_DB_PATH = os.environ.get(
    "USERS_DB_PATH", "/srv/data/private/familytree/data/users.sqlite"
)
TRUSTED_PROXY_CIDRS = tuple(
    ipaddress.ip_network(cidr.strip(), strict=False)
    for cidr in os.environ.get(
        "TRUSTED_PROXY_CIDRS", "127.0.0.1/32,::1/128"
    ).split(",")
    if cidr.strip()
)

admin_visitors_bp = Blueprint("admin_visitors", __name__)


def get_db():
    conn = sqlite3.connect(VISITORS_DB_PATH, timeout=10.0)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()
    c = conn.cursor()
    c.execute(
        """
        CREATE TABLE IF NOT EXISTS visit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ip TEXT,
            user_agent TEXT,
            referer TEXT,
            path TEXT,
            device_type TEXT,
            browser TEXT,
            is_admin INTEGER DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """
    )
    c.execute(
        "CREATE INDEX IF NOT EXISTS idx_visit_logs_created_at ON visit_logs(created_at)"
    )
    c.execute("CREATE INDEX IF NOT EXISTS idx_visit_logs_ip ON visit_logs(ip)")
    conn.commit()
    conn.close()


def parse_user_agent(ua_raw):
    if not ua_raw:
        return "Nieznane", "Nieznana"
    ua = ua_raw.lower()

    # Device
    if any(k in ua for k in ["mobile", "android", "iphone", "ipod"]):
        device = "Telefon" if "mobile" in ua else "Tablet"
    elif any(k in ua for k in ["ipad", "tablet"]):
        device = "Tablet"
    elif any(
        k in ua
        for k in ["bot", "crawler", "spider", "curl", "wget", "slurp", "python"]
    ):
        device = "Bot / Skrypt"
    else:
        device = "Komputer"

    # Browser
    if "edg/" in ua or "edge/" in ua:
        browser = "Edge"
    elif "opr/" in ua or "opera" in ua:
        browser = "Opera"
    elif "samsungbrowser" in ua:
        browser = "Samsung Internet"
    elif "chrome" in ua and "safari" in ua:
        browser = "Chrome"
    elif "firefox" in ua:
        browser = "Firefox"
    elif "safari" in ua:
        browser = "Safari"
    elif any(k in ua for k in ["curl", "python", "bot", "spider", "wget"]):
        browser = "Bot / Skrypt"
    else:
        browser = "Inna"

    return device, browser


def _parse_ip(value):
    if not value:
        return None
    try:
        return ipaddress.ip_address(value.strip())
    except ValueError:
        return None


def _is_trusted_proxy(address):
    return any(
        address.version == network.version and address in network
        for network in TRUSTED_PROXY_CIDRS
    )


def get_client_ip(req):
    remote_addr = _parse_ip(req.remote_addr)
    if remote_addr is None:
        return "127.0.0.1"
    if not _is_trusted_proxy(remote_addr):
        return str(remote_addr)

    forwarded_for = req.headers.get("X-Forwarded-For", "")
    for forwarded_addr in reversed(forwarded_for.split(",")):
        address = _parse_ip(forwarded_addr)
        if address is not None and not _is_trusted_proxy(address):
            return str(address)

    real_ip = _parse_ip(req.headers.get("X-Real-IP"))
    if real_ip is not None and not _is_trusted_proxy(real_ip):
        return str(real_ip)

    return str(remote_addr)


def is_admin_user():
    """Verify if the current request is authenticated as 'matman' with role 5."""
    try:
        from flask_jwt_extended import verify_jwt_in_request, get_jwt_identity

        # Allow verifying either from headers or query param
        verify_jwt_in_request(optional=False)
        identity = get_jwt_identity()
        if not identity:
            return False

        # Query user database
        conn = sqlite3.connect(USERS_DB_PATH, timeout=5.0)
        c = conn.cursor()
        # Identity is hex string without dashes or UUID
        clean_id = str(identity).replace("-", "").lower()
        c.execute(
            "SELECT name, role FROM users WHERE LOWER(REPLACE(id, '-', '')) = ? LIMIT 1",
            (clean_id,),
        )
        row = c.fetchone()
        conn.close()

        if row:
            name, role = row[0], row[1]
            # Role 5 = ROLE_ADMIN; Must be matman
            if role == 5 and name == "matman":
                return True
    except Exception:
        return False
    return False


def log_visit(ip, user_agent="", referer="", path="/", is_admin=False):
    try:
        # Filter out internal healthchecks
        if ip in ("127.0.0.1", "::1", "localhost") and (
            "curl" in user_agent.lower() or "healthcheck" in user_agent.lower()
        ):
            return

        conn = get_db()
        c = conn.cursor()

        # Debounce: avoid logging identical (ip, path) within the last 10 seconds
        c.execute(
            """
            SELECT id FROM visit_logs 
            WHERE ip = ? AND path = ? 
              AND created_at >= datetime('now', 'localtime', '-10 seconds')
            LIMIT 1
        """,
            (ip, path),
        )
        if c.fetchone():
            conn.close()
            return

        device, browser = parse_user_agent(user_agent)
        c.execute(
            """
            INSERT INTO visit_logs (ip, user_agent, referer, path, device_type, browser, is_admin, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime'))
        """,
            (
                ip,
                user_agent,
                referer,
                path,
                device,
                browser,
                1 if is_admin else 0,
            ),
        )
        conn.commit()
        conn.close()
    except Exception as e:
        print("[VisitorTracker] Błąd zapisu logu wizyty:", e)


def get_visit_logs(limit=150, offset=0, search=None):
    conn = get_db()
    c = conn.cursor()

    query = "SELECT * FROM visit_logs"
    params = []
    if search:
        query += " WHERE ip LIKE ? OR user_agent LIKE ? OR path LIKE ? OR device_type LIKE ? OR browser LIKE ? OR referer LIKE ?"
        pattern = f"%{search}%"
        params.extend([pattern, pattern, pattern, pattern, pattern, pattern])

    query += " ORDER BY id DESC LIMIT ? OFFSET ?"
    params.extend([limit, offset])

    c.execute(query, params)
    rows = [dict(r) for r in c.fetchall()]

    # Statistics
    c.execute("SELECT COUNT(*) FROM visit_logs")
    total_count = c.fetchone()[0]

    c.execute("SELECT COUNT(DISTINCT ip) FROM visit_logs")
    unique_ips = c.fetchone()[0]

    c.execute(
        "SELECT COUNT(*) FROM visit_logs WHERE date(created_at) = date('now', 'localtime')"
    )
    today_count = c.fetchone()[0]

    conn.close()
    return {
        "success": True,
        "visits": rows,
        "total": total_count,
        "uniqueIps": unique_ips,
        "todayVisits": today_count,
    }


def clear_visit_logs():
    conn = get_db()
    c = conn.cursor()
    c.execute("DELETE FROM visit_logs")
    conn.commit()
    conn.close()
    return {"success": True}


@admin_visitors_bp.route("/api/admin/logs/visits", methods=["GET"])
def api_get_visit_logs():
    if not is_admin_user():
        return (
            jsonify(
                {
                    "success": False,
                    "error": "Brak uprawnień. Dostęp tylko dla administratora matman.",
                }
            ),
            403,
        )

    try:
        limit = min(int(request.args.get("limit", 150)), 500)
    except (ValueError, TypeError):
        limit = 150

    try:
        offset = max(int(request.args.get("offset", 0)), 0)
    except (ValueError, TypeError):
        offset = 0

    search = request.args.get("q", "").strip() or None
    return jsonify(get_visit_logs(limit=limit, offset=offset, search=search))


@admin_visitors_bp.route("/api/admin/logs/visits/clear", methods=["POST"])
def api_clear_visit_logs():
    if not is_admin_user():
        return (
            jsonify(
                {
                    "success": False,
                    "error": "Brak uprawnień. Dostęp tylko dla administratora matman.",
                }
            ),
            403,
        )

    return jsonify(clear_visit_logs())


def should_log_request(req):
    """Determine whether an incoming HTTP request should be logged as a visit."""
    if req.method not in ("GET", "HEAD"):
        return False

    path = req.path
    if (
        path.startswith("/api/")
        or path == "/ready"
        or path.startswith("/ready")
        or path == "/favicon.ico"
    ):
        return False

    # Ignore static file assets
    ext = os.path.splitext(path)[1].lower()
    if ext in (
        ".js",
        ".css",
        ".png",
        ".jpg",
        ".jpeg",
        ".gif",
        ".svg",
        ".ico",
        ".woff",
        ".woff2",
        ".ttf",
        ".map",
        ".webmanifest",
        ".json",
        ".xml",
        ".txt",
    ):
        return False

    return True


def init_visitors_tracker(app):
    """Initialize visitor tracking and register routes in the Flask application."""
    init_db()
    app.register_blueprint(admin_visitors_bp)

    @app.before_request
    def track_visitor():
        if should_log_request(request):
            client_ip = get_client_ip(request)
            ua = request.headers.get("User-Agent", "")
            referer = request.headers.get("Referer", "")
            is_adm = is_admin_user()
            log_visit(
                ip=client_ip,
                user_agent=ua,
                referer=referer,
                path=request.path or "/",
                is_admin=is_adm,
            )
