"""Bounded attachment parsing and direct, public-IP-only HTTP connections."""
from __future__ import annotations

import base64
import binascii
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FutureTimeout
import http.client
import ipaddress
import json as json_module
import socket
import ssl
import threading
import time
from urllib.parse import urlencode, urljoin, urlsplit, urlunsplit

import httpx

MAX_UPLOAD_BYTES = 4 * 1024 * 1024
MAX_RESPONSE_BYTES = 2 * 1024 * 1024
MAX_REDIRECTS = 4
SUPPORTED_MIMES = frozenset({"image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif", "application/pdf", "text/plain"})
_DNS_POOL = ThreadPoolExecutor(max_workers=4, thread_name_prefix="attachment-dns")
_DNS_SLOTS = threading.BoundedSemaphore(4)


class AttachmentFetchError(ValueError):
    """Safe, user-facing failure without remote body, URL query or credentials."""


def public_ip(value: str) -> bool:
    try:
        ip = ipaddress.ip_address(value)
        return (ip.is_global and not ip.is_multicast and not ip.is_reserved
                and value != "168.63.129.16"  # Azure platform virtual IP is not a public attachment origin.
                and not (ip.version == 6 and ip in ipaddress.ip_network("64:ff9b::/96"))
                and not ip.is_unspecified and not getattr(ip, "ipv4_mapped", None)
                and not getattr(ip, "sixtofour", None) and not getattr(ip, "teredo", None))
    except ValueError:
        return False


def validate_url(value: str) -> str:
    value = value.strip()
    if not value or any(ord(c) <= 32 or ord(c) == 127 for c in value) or "\\" in value:
        raise AttachmentFetchError("Đường dẫn đính kèm không hợp lệ.")
    # Preserve bare host links, but never reinterpret an unsupported scheme.
    if "://" not in value and ":" not in value and not value.startswith("//"):
        value = "https://" + value
    try:
        parsed = urlsplit(value)
        host = (parsed.hostname or "").encode("idna").decode("ascii").lower().rstrip(".")
        if (parsed.scheme not in {"http", "https"} or not host or parsed.username is not None
                or parsed.password is not None or parsed.port not in {None, 80, 443}
                or "%" in host or host == "localhost" or "." not in host and ":" not in host
                or host.endswith((".localhost", ".local", ".internal", ".localdomain"))):
            raise ValueError
        try:
            ipaddress.ip_address(host)
        except ValueError:
            pass
        else:
            if not public_ip(host):
                raise ValueError
        return value
    except (ValueError, UnicodeError) as exc:
        raise AttachmentFetchError("Chỉ chấp nhận URL HTTP/HTTPS công khai, không có thông tin đăng nhập hoặc cổng riêng.") from exc


def decode_attachment(content: str, mime: str | None) -> tuple[str, str, bytes]:
    """Strict base64, bounded before allocation, and MIME/data-URL agreement."""
    header_mime = None
    if content.startswith("data:"):
        header, separator, content = content.partition(",")
        if not separator or not header.endswith(";base64"):
            raise ValueError("Data URL phải dùng định dạng base64 hợp lệ.")
        header_mime = header[5:-7].lower()
    normalize = lambda value: "image/jpeg" if value == "image/jpg" else value
    mime = normalize((mime or header_mime or "").strip().lower())
    if mime not in SUPPORTED_MIMES or (header_mime and normalize(header_mime) != mime):
        raise ValueError("MIME đính kèm không được hỗ trợ hoặc không khớp Data URL.")
    if len(content) > 4 * ((MAX_UPLOAD_BYTES + 2) // 3):
        raise ValueError("Tệp đính kèm vượt quá giới hạn 4 MiB.")
    try:
        decoded = base64.b64decode(content, validate=True)
    except (ValueError, binascii.Error) as exc:
        raise ValueError("Nội dung base64 không hợp lệ.") from exc
    if not decoded or len(decoded) > MAX_UPLOAD_BYTES:
        raise ValueError("Tệp đính kèm rỗng hoặc vượt quá giới hạn 4 MiB.")
    return content, mime, decoded


def _resolve_public(host: str, port: int, timeout: float) -> list[tuple]:
    if not _DNS_SLOTS.acquire(blocking=False):
        raise AttachmentFetchError("Đang bận xác minh địa chỉ đính kèm. Vui lòng thử lại.")
    try:
        future = _DNS_POOL.submit(socket.getaddrinfo, host, port, type=socket.SOCK_STREAM)
    except Exception:
        _DNS_SLOTS.release()
        raise
    future.add_done_callback(lambda _: _DNS_SLOTS.release())
    try:
        addresses = future.result(timeout=timeout)
    except (FutureTimeout, OSError) as exc:
        raise AttachmentFetchError("Không thể xác minh địa chỉ công khai của đính kèm trong thời gian cho phép.") from exc
    if not addresses or any(not public_ip(info[4][0]) for info in addresses):
        raise AttachmentFetchError("Địa chỉ đính kèm không phải đích công khai an toàn.")
    return addresses


def _remaining(deadline: float) -> float:
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise AttachmentFetchError("Hết thời gian tải đính kèm.")
    return remaining


def _connect_public(host: str, port: int, scheme: str, deadline: float):
    addresses = _resolve_public(host, port, _remaining(deadline))
    family, kind, proto, _, address = addresses[0]
    sock = socket.socket(family, kind, proto)
    try:
        sock.settimeout(_remaining(deadline))
        # Numeric sockaddr: no second hostname resolution between validation and connect.
        sock.connect(address)
        if sock.getpeername()[0] != address[0] or not public_ip(sock.getpeername()[0]):
            raise AttachmentFetchError("Kết nối đính kèm không khớp địa chỉ đã xác minh.")
        if scheme == "https":
            sock.settimeout(_remaining(deadline))
            sock = ssl.create_default_context().wrap_socket(sock, server_hostname=host)
            if sock.getpeername()[0] != address[0]:
                raise AttachmentFetchError("Địa chỉ kết nối TLS không khớp.")
        return sock
    except BaseException:
        sock.close()
        raise


def safe_request(method: str, url: str, *, params=None, json=None, headers=None,
                 timeout: float = 5.0, follow_redirects: bool = False,
                 max_bytes: int = MAX_RESPONSE_BYTES, max_redirects: int = MAX_REDIRECTS) -> httpx.Response:
    """No proxies/cookies; verified TLS hostname and pinned public peer on every hop.

    Refuse compression to bound both wire and decoded bytes. A watchdog bounds
    trickle responses as well as the ordinary socket inactivity timeout.
    """
    deadline = time.monotonic() + min(timeout, 20.0)
    max_bytes = min(max_bytes, MAX_RESPONSE_BYTES)
    current = validate_url(url)
    if params:
        parsed = urlsplit(current)
        query = urlencode(params)
        current = urlunsplit(parsed._replace(query="&".join(filter(None, [parsed.query, query]))))
    body = json_module.dumps(json).encode("utf-8") if json is not None else None
    try:
        for hop in range(min(max_redirects, MAX_REDIRECTS) + 1):
            parsed = urlsplit(validate_url(current))
            host = parsed.hostname.encode("idna").decode("ascii")
            port = parsed.port or (443 if parsed.scheme == "https" else 80)
            sock = _connect_public(host, port, parsed.scheme, deadline)
            connection = http.client.HTTPConnection(host, port, timeout=timeout)
            connection.sock = sock
            expired = threading.Event()

            def expire(sock=sock, expired=expired):
                expired.set()
                try:
                    sock.shutdown(socket.SHUT_RDWR)
                except OSError:
                    pass
                sock.close()

            timer = threading.Timer(max(0, deadline - time.monotonic()), expire)
            timer.daemon = True
            timer.start()
            try:
                request_headers = {k: v for k, v in (headers or {}).items()
                                   if k.lower() not in {"host", "authorization", "cookie", "accept-encoding"}}
                request_headers["Accept-Encoding"] = "identity"
                if body is not None:
                    request_headers["Content-Type"] = "application/json"
                target = httpx.URL(current).raw_path.decode("ascii")
                connection.request(method, target, body=body, headers=request_headers)
                response = connection.getresponse()
                response_headers = dict(response.getheaders())
                location = response.getheader("Location")
                if response.status in {301, 302, 303, 307, 308}:
                    if not location:
                        raise AttachmentFetchError("Chuyển hướng đính kèm thiếu địa chỉ.")
                    next_url = validate_url(urljoin(current, location))
                    next_parsed = urlsplit(next_url)
                    _resolve_public(next_parsed.hostname, next_parsed.port or (443 if next_parsed.scheme == "https" else 80), _remaining(deadline))
                    if follow_redirects:
                        if hop >= min(max_redirects, MAX_REDIRECTS):
                            raise AttachmentFetchError("Đính kèm chuyển hướng quá nhiều lần.")
                        # Never replay an API POST/body (possibly containing secrets) to a new origin.
                        if method != "GET":
                            raise AttachmentFetchError("Không cho phép chuyển hướng yêu cầu gửi dữ liệu.")
                        current = next_url
                        continue
                length = response.getheader("Content-Length")
                if length is not None and (not length.isdecimal() or int(length) > max_bytes):
                    raise AttachmentFetchError("Phản hồi đính kèm vượt giới hạn dung lượng.")
                if response.getheader("Content-Encoding", "identity").lower() != "identity":
                    raise AttachmentFetchError("Máy chủ đính kèm gửi định dạng nén không được hỗ trợ.")
                chunks, size = [], 0
                while True:
                    sock.settimeout(_remaining(deadline))
                    chunk = response.read1(min(65536, max_bytes - size + 1))
                    if not chunk:
                        break
                    size += len(chunk)
                    if size > max_bytes:
                        raise AttachmentFetchError("Phản hồi đính kèm vượt giới hạn dung lượng.")
                    chunks.append(chunk)
                if expired.is_set():
                    raise AttachmentFetchError("Hết thời gian tải đính kèm.")
                if length is not None and size != int(length):
                    raise AttachmentFetchError("Nội dung đính kèm tải về chưa đầy đủ.")
                return httpx.Response(response.status, headers=response_headers, content=b"".join(chunks), request=httpx.Request(method, current))
            finally:
                timer.cancel()
                connection.close()
    except AttachmentFetchError:
        raise
    except (OSError, http.client.HTTPException, ValueError) as exc:
        raise AttachmentFetchError("Không thể tải đính kèm an toàn hoặc đã hết thời gian chờ.") from exc
    raise AttachmentFetchError("Không thể tải đính kèm an toàn.")


def safe_get(url: str, **kwargs) -> httpx.Response:
    return safe_request("GET", url, **kwargs)


def safe_post(url: str, **kwargs) -> httpx.Response:
    return safe_request("POST", url, **kwargs)
