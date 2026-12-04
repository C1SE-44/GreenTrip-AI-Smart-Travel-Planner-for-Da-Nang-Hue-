"""Run with --confcutdir=tests/security_c61; no app startup/settings/.env imports."""
import ast
import base64
import http.client
import json
from pathlib import Path
import socket
import subprocess
import sys
import types
from urllib.parse import unquote, urlparse
from unittest.mock import MagicMock

import httpx
import pytest
from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from app.trips import attachment_security as security
from app.trips.schemas import CopilotAttachmentPayload, CopilotChatRequest, TripContextPayload

PUBLIC = "93.184.216.34"
URL = "https://public.example/article"


@pytest.fixture(autouse=True)
def forbid_external_services(monkeypatch):
    def forbidden(*args, **kwargs):
        raise AssertionError("Real network/settings access forbidden in C6.1 tests")
    monkeypatch.setattr(socket, "socket", forbidden)
    monkeypatch.setattr(socket, "getaddrinfo", forbidden)
    monkeypatch.setattr(httpx, "get", forbidden)
    monkeypatch.setattr(httpx, "post", forbidden)
    monkeypatch.setattr(httpx.Client, "send", forbidden)
    yield


def source_function(name, **globals_):
    """Exercise actual production functions without importing app.config or app.main."""
    path = Path(__file__).resolve().parents[2] / "app/trips/copilot_attachments.py"
    tree = ast.parse(path.read_text(encoding="utf-8"))
    node = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == name)
    module = ast.Module(body=[node], type_ignores=[])
    scope = {"Any": object, "CopilotAttachmentPayload": CopilotAttachmentPayload,
             "TripContextPayload": TripContextPayload, "AttachmentFetchError": security.AttachmentFetchError,
             "logger": MagicMock(), **globals_}
    exec(compile(ast.fix_missing_locations(module), str(path), "exec"), scope)
    return scope[name]


@pytest.mark.parametrize("mime", ["application/zip", "text/html", "image/svg+xml", "application/octet-stream"])
def test_unsupported_mime(mime):
    with pytest.raises(ValidationError, match="MIME"):
        CopilotAttachmentPayload(type="file", mime_type=mime, extracted_text="data")


@pytest.mark.parametrize("content", ["!bad!", "YW Jj", "abcd=broken", "é", "", "data:image/png,abcd", "data:text/plain;base64,YQ=="])
def test_malformed_or_mismatched_base64(content):
    with pytest.raises(ValidationError):
        CopilotAttachmentPayload(type="file", mime_type="image/png", content_base64=content)


def test_oversized_decoded_upload_and_exact_boundary():
    exact = base64.b64encode(b"x" * security.MAX_UPLOAD_BYTES).decode()
    assert len(CopilotAttachmentPayload(type="receipt", mime_type="application/pdf", content_base64=exact).content_base64) == len(exact)
    too_large = base64.b64encode(b"x" * (security.MAX_UPLOAD_BYTES + 1)).decode()
    with pytest.raises(ValidationError, match="4 MiB"):
        CopilotAttachmentPayload(type="receipt", mime_type="application/pdf", content_base64=too_large)


@pytest.mark.parametrize("mime", sorted(security.SUPPORTED_MIMES))
def test_supported_files_and_receipts(mime):
    payload = CopilotAttachmentPayload(type="receipt", mime_type=mime, content_base64=base64.b64encode(b"bounded content").decode())
    assert payload.mime_type == ("image/jpeg" if mime == "image/jpg" else mime)


def test_data_url_and_extracted_receipt_text():
    attachment = CopilotAttachmentPayload(type="file", content_base64="data:image/png;base64,YQ==")
    assert attachment.mime_type == "image/png" and attachment.content_base64 == "YQ=="
    assert CopilotAttachmentPayload(type="receipt", extracted_text="Booking A").extracted_text == "Booking A"
    with pytest.raises(ValidationError):
        CopilotAttachmentPayload(type="file", file_name="missing.png", mime_type="image/png")


@pytest.mark.parametrize("url", ["ftp://public.example/a", "file:///a", "javascript:alert(1)", "data:text/plain,hello", "//public.example/a", "https://user:pass@public.example/", "https://public.example:8080/a", "https://public.example\\@127.0.0.1/a", "https://public.example/\r\nHost: evil"])
def test_unsupported_url_syntax(url):
    with pytest.raises(ValidationError):
        CopilotAttachmentPayload(type="link", url=url)


@pytest.mark.parametrize("ip", ["localhost", "127.0.0.1", "10.0.0.1", "192.168.1.1", "169.254.169.254", "100.100.100.200", "168.63.129.16", "0.0.0.0", "224.0.0.1", "[::1]", "[fe80::1]", "[::ffff:127.0.0.1]", "[64:ff9b::a00:1]"])
def test_nonpublic_literal_never_fetches(ip):
    with pytest.raises(security.AttachmentFetchError):
        security.safe_get(f"http://{ip}/")


def test_bare_public_link_preserved_without_dns_at_validation():
    assert CopilotAttachmentPayload(type="link", url="public.example/article").url == URL


def dns_row(ip):
    return (socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, 443))


@pytest.mark.parametrize("addresses", [[], [dns_row("127.0.0.1")], [dns_row(PUBLIC), dns_row("10.0.0.1")]])
def test_dns_private_or_mixed_answers_rejected(monkeypatch, addresses):
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **k: addresses)
    with pytest.raises(security.AttachmentFetchError):
        security._resolve_public("public.example", 443, 1)


def test_connection_pins_ip_without_second_dns_and_preserves_tls_hostname(monkeypatch):
    calls = []
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **k: calls.append(a[0]) or [dns_row(PUBLIC)])
    sock = MagicMock()
    sock.getpeername.return_value = (PUBLIC, 443)
    monkeypatch.setattr(socket, "socket", lambda *a: sock)
    context = MagicMock()
    context.wrap_socket.return_value = sock
    monkeypatch.setattr(security.ssl, "create_default_context", lambda: context)
    assert security._connect_public("public.example", 443, "https", security.time.monotonic() + 1) is sock
    sock.connect.assert_called_once_with((PUBLIC, 443))
    context.wrap_socket.assert_called_once_with(sock, server_hostname="public.example")
    assert calls == ["public.example"]


@pytest.mark.parametrize("peer", ["10.0.0.1", "8.8.8.8"])
def test_dns_rebinding_or_connection_mismatch_fails_before_http(monkeypatch, peer):
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **k: [dns_row(PUBLIC)])
    sock = MagicMock()
    sock.getpeername.return_value = (peer, 443)
    monkeypatch.setattr(socket, "socket", lambda *a: sock)
    with pytest.raises(security.AttachmentFetchError, match="không khớp"):
        security._connect_public("public.example", 443, "http", security.time.monotonic() + 1)
    sock.close.assert_called_once()


class Response:
    def __init__(self, status=200, headers=None, chunks=None):
        self.status, self.headers, self.chunks = status, headers or {}, iter(chunks or [b"hello"])
        self.reads = []
    def getheader(self, name, default=None):
        return self.headers.get(name, default)
    def getheaders(self):
        return list(self.headers.items())
    def read1(self, size):
        self.reads.append(size)
        return next(self.chunks, b"")


def fake_http(monkeypatch, responses):
    connections, destinations = [], []
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **k: [dns_row(PUBLIC)])
    monkeypatch.setattr(security, "_connect_public", lambda host, *a: destinations.append(host) or MagicMock())
    responses = iter(responses)
    def factory(*args, **kwargs):
        conn = MagicMock()
        conn.getresponse.return_value = next(responses)
        connections.append(conn)
        return conn
    monkeypatch.setattr(http.client, "HTTPConnection", factory)
    return connections, destinations


def test_legitimate_public_download_and_cleanup(monkeypatch):
    connections, destinations = fake_http(monkeypatch, [Response(headers={"Content-Type": "text/html"})])
    result = security.safe_get(URL)
    assert result.content == b"hello" and result.status_code == 200 and str(result.url) == URL
    assert destinations == ["public.example"]
    connections[0].close.assert_called_once()
    assert connections[0].request.call_args.kwargs["headers"]["Accept-Encoding"] == "identity"


def test_unicode_url_path_and_query_preserved(monkeypatch):
    connections, _ = fake_http(monkeypatch, [Response()])
    security.safe_get("https://public.example/ẩm-thực", params={"q": "Huế"})
    target = connections[0].request.call_args.args[1]
    assert target.startswith("/%E1%BA%A9m-th%E1%BB%B1c?") and "q=Hu%E1%BA%BF" in target


def test_truncated_response_rejected(monkeypatch):
    fake_http(monkeypatch, [Response(headers={"Content-Length": "10"}, chunks=[b"short"])])
    with pytest.raises(security.AttachmentFetchError, match="chưa đầy đủ"):
        security.safe_get(URL)


@pytest.mark.parametrize("destination", ["http://127.0.0.1/private", "http://169.254.169.254/latest/meta-data", "http://10.0.0.1/", "http://internal.example/"])
def test_redirect_to_forbidden_destination(monkeypatch, destination):
    connections, destinations = fake_http(monkeypatch, [Response(302, {"Location": destination})])
    monkeypatch.setattr(socket, "getaddrinfo", lambda host, *a, **k: [dns_row("10.0.0.1" if host == "internal.example" else PUBLIC)])
    with pytest.raises(security.AttachmentFetchError):
        security.safe_get(URL, follow_redirects=True)
    assert len(connections) == 1 and destinations == ["public.example"]


def test_excessive_redirects_and_public_relative_redirect(monkeypatch):
    connections, _ = fake_http(monkeypatch, [Response(302, {"Location": "/again"}) for _ in range(5)])
    with pytest.raises(security.AttachmentFetchError, match="quá nhiều"):
        security.safe_get(URL, follow_redirects=True)
    assert len(connections) == 5
    fake_http(monkeypatch, [Response(302, {"Location": "/ok"}), Response()])
    assert str(security.safe_get(URL, follow_redirects=True).url).endswith("/ok")


@pytest.mark.parametrize("headers,chunks", [({"Content-Length": "9999999"}, [b"x"]), ({}, [b"123456", b"123456"]), ({"Content-Encoding": "gzip"}, [b"compressed"]), ({"Content-Length": "nonsense"}, [])])
def test_oversized_or_unbounded_response(monkeypatch, headers, chunks):
    response = Response(headers=headers, chunks=chunks)
    connections, _ = fake_http(monkeypatch, [response])
    with pytest.raises(security.AttachmentFetchError):
        security.safe_get(URL, max_bytes=10)
    connections[0].close.assert_called_once()
    assert all(size <= 11 for size in response.reads)


def test_upstream_timeout_and_no_post_redirect_replay(monkeypatch):
    connections, _ = fake_http(monkeypatch, [Response()])
    connections.clear()
    def factory(*args, **kwargs):
        conn = MagicMock()
        conn.getresponse.side_effect = socket.timeout()
        connections.append(conn)
        return conn
    monkeypatch.setattr(http.client, "HTTPConnection", factory)
    with pytest.raises(security.AttachmentFetchError):
        security.safe_get(URL)
    connections[0].close.assert_called_once()
    connections, _ = fake_http(monkeypatch, [Response(307, {"Location": "https://other.example/"})])
    with pytest.raises(security.AttachmentFetchError):
        security.safe_post(URL, json={"private": "data"}, follow_redirects=True)
    assert len(connections) == 1


def test_dns_deadline_and_capacity_fail_closed(monkeypatch):
    future = MagicMock()
    future.result.side_effect = security.FutureTimeout()
    monkeypatch.setattr(security._DNS_POOL, "submit", lambda *a, **k: future)
    slots = MagicMock()
    slots.acquire.return_value = True
    monkeypatch.setattr(security, "_DNS_SLOTS", slots)
    with pytest.raises(security.AttachmentFetchError):
        security._resolve_public("public.example", 443, .01)
    future.result.assert_called_once_with(timeout=.01)
    slots.acquire.return_value = False
    with pytest.raises(security.AttachmentFetchError):
        security._resolve_public("public.example", 443, .01)


def test_all_attachment_outbound_paths_use_guarded_fetcher():
    text = (Path(__file__).resolve().parents[2] / "app/trips/copilot_attachments.py").read_text(encoding="utf-8")
    tree = ast.parse(text)
    unsafe = [n for n in ast.walk(tree) if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute)
              and isinstance(n.func.value, ast.Name) and n.func.value.id == "httpx"]
    assert unsafe == []
    assert text.count("safe_get(") >= 8 and text.count("safe_post(") == 2


def test_vision_and_receipt_payload_remain_valid_and_content_is_untrusted():
    captured = []
    analyze = source_function("_analyze_attachment_with_gemini",
        get_settings=lambda: types.SimpleNamespace(gemini_configured=True, GEMINI_MODEL="mock", GEMINI_API_KEY="fake"),
        _format_budget_context=lambda ctx: "test budget", json=json,
        decode_attachment=security.decode_attachment, _ALLOWED_IMAGE_MIMES=security.SUPPORTED_MIMES - {"text/plain"},
        safe_post=lambda url, **kwargs: captured.append(kwargs["json"]) or httpx.Response(200, json={"candidates": []}),
        httpx=httpx)
    analyze(CopilotAttachmentPayload(type="receipt", mime_type="image/png", content_base64="YQ=="), "read receipt", TripContextPayload(), None)
    payload = captured[0]
    assert "DỮ LIỆU KHÔNG ĐÁNG TIN" in payload["system_instruction"]["parts"][0]["text"]
    assert any(p.get("inline_data", {}).get("data") == "YQ==" for p in payload["contents"][0]["parts"])


def test_fresh_dns_answer_after_preflight_cannot_rebind(monkeypatch):
    answers = iter([[dns_row(PUBLIC)], [dns_row("10.0.0.1")]])
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **k: next(answers))
    assert security._resolve_public("public.example", 443, 1)
    with pytest.raises(security.AttachmentFetchError):
        security._connect_public("public.example", 443, "https", security.time.monotonic() + 1)


def test_tls_certificate_failure_closes_socket(monkeypatch):
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **k: [dns_row(PUBLIC)])
    sock = MagicMock()
    sock.getpeername.return_value = (PUBLIC, 443)
    monkeypatch.setattr(socket, "socket", lambda *a: sock)
    context = MagicMock()
    context.wrap_socket.side_effect = security.ssl.SSLCertVerificationError("mismatch")
    monkeypatch.setattr(security.ssl, "create_default_context", lambda: context)
    with pytest.raises(security.ssl.SSLCertVerificationError):
        security._connect_public("public.example", 443, "https", security.time.monotonic() + 1)
    sock.close.assert_called_once()


def test_trickle_response_watchdog_closes_socket(monkeypatch):
    connections, _ = fake_http(monkeypatch, [Response(chunks=[b"a"])])
    timers = []
    class Timer:
        def __init__(self, interval, action):
            self.action, self.interval = action, interval
            timers.append(self)
        def start(self):
            pass
        def cancel(self):
            pass
    monkeypatch.setattr(security.threading, "Timer", Timer)
    original = http.client.HTTPConnection
    def factory(*args, **kwargs):
        conn = original(*args, **kwargs)
        conn.getresponse.side_effect = lambda: (timers[0].action(), Response(chunks=[b"a"]))[1]
        return conn
    monkeypatch.setattr(http.client, "HTTPConnection", factory)
    with pytest.raises(security.AttachmentFetchError, match="thời gian"):
        security.safe_get(URL)
    assert 0 < timers[0].interval <= 5
    connections[0].sock.shutdown.assert_called_once_with(socket.SHUT_RDWR)


def test_http_and_stream_expose_safe_attachment_error_without_success():
    from fastapi import Depends, HTTPException
    from fastapi import status
    from app.trips.schemas import CopilotChatResponse
    root = Path(__file__).resolve().parents[2] / "app/trips"
    def rejected(*args):
        raise security.AttachmentFetchError("Không thể tải đính kèm an toàn.")
    scope = {"AttachmentFetchError": security.AttachmentFetchError, "CopilotChatRequest": CopilotChatRequest,
             "CopilotChatResponse": CopilotChatResponse, "Connection": object, "Depends": Depends,
             "HTTPException": HTTPException, "status": status, "get_trips_connection": lambda: None,
             "process_copilot_chat": rejected, "logger": MagicMock()}
    tree = ast.parse((root / "router.py").read_text(encoding="utf-8"))
    node = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "copilot_chat")
    node.decorator_list = []
    exec(compile(ast.Module(body=[node], type_ignores=[]), "router.py", "exec"), scope)
    with pytest.raises(HTTPException) as caught:
        scope["copilot_chat"](CopilotChatRequest(message="test"), object())
    assert caught.value.status_code == 422 and "an toàn" in caught.value.detail
    from contextlib import nullcontext
    scope.update(Iterator=object, get_connection=lambda: nullcontext(object()),
                 format_sse_event=lambda event, payload: (event, payload), Any=object)
    tree = ast.parse((root / "copilot_stream.py").read_text(encoding="utf-8"))
    # Retain postponed annotations used by the production module.
    node = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "stream_copilot_chat_events")
    exec(compile("from __future__ import annotations\n" + ast.unparse(node), "stream.py", "exec"), scope)
    events = list(scope["stream_copilot_chat_events"](CopilotChatRequest(message="test")))
    assert events[-1] == ("error", {"detail": "Không thể tải đính kèm an toàn."})
    assert not any(event in {"complete", "done"} for event, payload in events)


def metadata_fetcher():
    return source_function("fetch_link_metadata", detect_link_platform=lambda url: "Bài viết du lịch",
        urlparse=urlparse, unquote=unquote, _detect_city_from_text=lambda *a: "Huế",
        is_safe_public_url=lambda url: True, safe_get=security.safe_get, _BROWSER_HEADERS={},
        _extract_html_metadata=lambda text: {"title": "Huế", "description": "A place", "snippet": text, "thumbnail_url": ""},
        _is_bot_challenge_text=lambda text: False)


def test_public_article_metadata_and_forbidden_redirect_integration(monkeypatch):
    fetch = metadata_fetcher()
    fake_http(monkeypatch, [Response(headers={"Content-Type": "text/html"}, chunks=[b"Article"])])
    result = fetch(URL)
    assert result["metadata_source"] == "html_page" and result["title"] == "Huế"
    fake_http(monkeypatch, [Response(302, {"Location": "http://169.254.169.254/"})])
    with pytest.raises(security.AttachmentFetchError):
        fetch(URL)


def test_thumbnail_and_transcript_route_through_bounded_fetch(monkeypatch):
    thumbnail = source_function("_fetch_image_as_inline_data", is_safe_public_url=lambda url: True,
        safe_get=security.safe_get, _BROWSER_HEADERS={}, base64=base64)
    fake_http(monkeypatch, [Response(headers={"Content-Type": "image/png"}, chunks=[b"image"])])
    assert thumbnail(URL) == {"mime_type": "image/png", "data": base64.b64encode(b"image").decode()}
    fake_http(monkeypatch, [Response(headers={"Content-Type": "image/svg+xml"})])
    assert thumbnail(URL) is None
    fake_http(monkeypatch, [Response(302, {"Location": "http://127.0.0.1/"})])
    assert thumbnail(URL) is None
    transcript = source_function("_fetch_youtube_innertube_transcript", safe_post=security.safe_post,
        safe_get=security.safe_get, is_safe_public_url=lambda url: True,
        _parse_timedtext_xml_to_highlights=lambda text: text)
    body = json.dumps({"captions": {"playerCaptionsTracklistRenderer": {"captionTracks": [{"languageCode": "vi", "baseUrl": URL}]}}}).encode()
    fake_http(monkeypatch, [Response(chunks=[body]), Response(chunks=[b"captions"])])
    assert transcript("mock-video") == "captions"


def test_existing_schema_regression_uses_real_content():
    path = Path(__file__).resolve().parents[1] / "test_copilot_attachments.py"
    node = next(n for n in ast.parse(path.read_text(encoding="utf-8")).body if isinstance(n, ast.FunctionDef)
                and n.name == "test_copilot_request_schema_allows_empty_message_only_with_attachment")
    scope = {"pytest": pytest, "ValidationError": ValidationError,
             "CopilotChatRequest": CopilotChatRequest, "CopilotAttachmentPayload": CopilotAttachmentPayload}
    exec(compile(ast.Module(body=[node], type_ignores=[]), str(path), "exec"), scope)
    scope[node.name]()


def test_no_application_settings_database_or_external_clients_imported():
    # A full-suite collection legitimately imports app.main in other test modules.
    # Check this module's own import footprint in a fresh interpreter instead.
    code = """
import runpy, sys
runpy.run_path(sys.argv[1], run_name='attachment_import_probe')
for name in ('app.config', 'app.main', 'app.db.postgres', 'app.db.neo4j', 'redis', 'neo4j'):
    assert name not in sys.modules, f'Attachment security import leaked {name}'
"""
    result = subprocess.run([sys.executable, "-c", code, str(Path(__file__).resolve())],
                            capture_output=True, text=True, timeout=30)
    assert result.returncode == 0, result.stderr
