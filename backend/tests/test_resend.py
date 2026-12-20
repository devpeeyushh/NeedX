import json
from unittest.mock import Mock

import pytest

from app.access import mail_enabled, send_code


@pytest.mark.parametrize("status", [200, 403, 429])
def test_https_delivery(monkeypatch, caplog, status):
    monkeypatch.setenv("RESEND_API_KEY", "private-test-key")
    monkeypatch.delenv("RESEND_FROM", raising=False)
    assert not mail_enabled()
    monkeypatch.setenv("RESEND_FROM", "onboarding@resend.dev")
    assert mail_enabled()
    connection = Mock()
    monkeypatch.setattr("app.access.http.client.HTTPSConnection", connection)
    client = connection.return_value
    client.getresponse.return_value.status = status
    send_code("demo@example.org", "reset", "one-use-code")
    connection.assert_called_once_with("api.resend.com", timeout=10)
    method, path, body, headers = client.request.call_args.args
    assert (method, path) == ("POST", "/emails")
    assert headers["Authorization"] == "Bearer private-test-key"
    payload = json.loads(body)
    assert payload["to"] == ["demo@example.org"]
    assert "reset" in payload["subject"] and "one-use-code" in payload["text"]
    client.close.assert_called_once()
    assert bool(caplog.records) == (status >= 400)
    for value in ("one-use-code", "private-test-key", "demo@example.org"):
        assert value not in caplog.text
