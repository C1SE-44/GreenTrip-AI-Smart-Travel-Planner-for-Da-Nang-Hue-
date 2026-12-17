from datetime import datetime, timedelta, timezone
import json
import secrets
from typing import Any

import jwt

from app.auth.password import verify_password
from app.config import get_settings
from app.db.postgres import get_connection


class AuthServiceUnavailable(Exception):
    """Raised when the database or JWT configuration is unavailable."""


class GoogleVerificationUnavailable(AuthServiceUnavailable):
    """Google's verification transport or its configuration is unavailable."""


class GoogleVerificationTimeout(GoogleVerificationUnavailable):
    """The bounded Google certificate request timed out."""


class AccountNotActive(Exception):
    """Raised when the user exists and password is correct, but account is not active."""

    def __init__(self, status_val: str = "PENDING") -> None:
        self.status = str(status_val or "PENDING").strip().upper()
        super().__init__(self.status)


def authenticate_user(email: str, password: str) -> str | None:
    normalized_email = email.strip().lower()
    try:
        with get_connection() as connection:
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT user_id, password_hash, status
                    FROM public.users
                    WHERE LOWER(email) = %s
                    """,
                    (normalized_email,),
                )
                user = cursor.fetchone()
    except Exception as exc:
        raise AuthServiceUnavailable from exc

    if not user:
        return None

    try:
        is_valid = verify_password(password, user[1])
    except Exception:
        return None

    if not is_valid:
        return None

    status_val = user[2] if len(user) > 2 else "ACTIVE"
    normalized_status = (status_val or "").strip().upper()
    if normalized_status != "ACTIVE":
        raise AccountNotActive(normalized_status)

    return str(user[0])



def create_access_token(subject: str, role: str | None = None) -> str:
    settings = get_settings()
    if not settings.JWT_SECRET_KEY:
        raise AuthServiceUnavailable

    expires_at = datetime.now(timezone.utc) + timedelta(
        minutes=settings.JWT_ACCESS_TOKEN_EXPIRE_MINUTES
    )
    claims: dict[str, object] = {"sub": subject, "exp": expires_at, "type": "access"}
    if role:
        claims["role"] = role.strip().upper()
    try:
        return jwt.encode(
            claims,
            settings.JWT_SECRET_KEY,
            algorithm=settings.JWT_ALGORITHM,
        )
    except (jwt.PyJWTError, ValueError, TypeError):
        raise AuthServiceUnavailable from None


def decode_access_token(token: str) -> str | None:
    settings = get_settings()
    if not settings.JWT_SECRET_KEY:
        raise AuthServiceUnavailable
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
        )
        # ponytail: allow legacy tokens without "type" until expiry; reject OTP/email verification tokens
        if payload.get("scope") or payload.get("type") not in (None, "access"):
            return None
        return str(payload.get("sub")) if payload.get("sub") else None
    except (jwt.PyJWTError, ValueError, TypeError):
        return None


def create_verification_token(
    email: str, expires_in_hours: int = 24, *, user_id: str, token_id: str,
) -> str:
    """Bind the email link to one account and a persisted one-use challenge."""
    settings = get_settings()
    if not settings.JWT_SECRET_KEY:
        raise AuthServiceUnavailable

    expires_at = datetime.now(timezone.utc) + timedelta(hours=expires_in_hours)
    try:
        return jwt.encode(
            {
                "sub": email.strip().lower(),
                "uid": user_id,
                "jti": token_id,
                "type": "email_verification",
                "exp": expires_at,
            },
            settings.JWT_SECRET_KEY,
            algorithm=settings.JWT_ALGORITHM,
        )
    except (jwt.PyJWTError, ValueError, TypeError):
        raise AuthServiceUnavailable from None


def verify_email_token(token: str) -> dict[str, str] | None:
    """Verify purpose, expiry and account binding; legacy unbound links fail closed."""
    settings = get_settings()
    if not settings.JWT_SECRET_KEY:
        raise AuthServiceUnavailable

    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
            options={"require": ["sub", "uid", "jti", "type", "exp"]},
        )
        if payload.get("type") != "email_verification":
            return None
        if any(not isinstance(payload.get(key), str) or not payload[key].strip()
               for key in ("sub", "uid", "jti")):
            return None
        return {key: payload[key] for key in ("sub", "uid", "jti")}
    except (jwt.PyJWTError, ValueError, TypeError):
        return None


def create_password_reset_token(
    email: str, expires_in_minutes: int = 30, *, user_id: str, token_id: str,
) -> str:
    """Bind a one-time password reset link to an account and persisted challenge."""
    settings = get_settings()
    if not settings.JWT_SECRET_KEY:
        raise AuthServiceUnavailable

    expires_at = datetime.now(timezone.utc) + timedelta(minutes=expires_in_minutes)
    try:
        return jwt.encode(
            {
                "sub": email.strip().lower(),
                "uid": user_id,
                "jti": token_id,
                "type": "password_reset",
                "exp": expires_at,
            },
            settings.JWT_SECRET_KEY,
            algorithm=settings.JWT_ALGORITHM,
        )
    except (jwt.PyJWTError, ValueError, TypeError):
        raise AuthServiceUnavailable from None


def verify_password_reset_token(token: str) -> dict[str, str] | None:
    """Verify purpose, expiry and account binding for password reset links."""
    settings = get_settings()
    if not settings.JWT_SECRET_KEY:
        raise AuthServiceUnavailable

    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
            options={"require": ["sub", "uid", "jti", "type", "exp"]},
        )
        if payload.get("type") != "password_reset":
            return None
        if any(not isinstance(payload.get(key), str) or not payload[key].strip()
               for key in ("sub", "uid", "jti")):
            return None
        return {key: payload[key] for key in ("sub", "uid", "jti")}
    except (jwt.PyJWTError, ValueError, TypeError):
        return None


def verify_google_token(id_token_str: str) -> dict | None:
    """Verify a Google ID token and return user profile information if valid."""
    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token as google_id_token
    from google.auth import exceptions as google_errors
    import requests

    settings = get_settings()
    if not settings.GOOGLE_CLIENT_ID:
        raise GoogleVerificationUnavailable
    try:
        with requests.Session() as session:
            request = google_requests.Request(session=session)

            def bounded_request(url: str, method: str = "GET", body: Any = None,
                                headers: Any = None, **kwargs: Any) -> Any:
                # google-auth otherwise uses its much longer default certificate timeout.
                kwargs["timeout"] = (3, 5)  # connect, read (seconds)
                return request(url, method=method, body=body, headers=headers, **kwargs)

            idinfo = google_id_token.verify_oauth2_token(
                id_token_str,
                bounded_request,
                audience=settings.GOOGLE_CLIENT_ID,
            )
        if idinfo.get("iss") not in ["accounts.google.com", "https://accounts.google.com"]:
            return None
        email = idinfo.get("email")
        if not email:
            return None
        return {
            "email": email,
            "full_name": idinfo.get("name") or email.split("@")[0],
            "google_id": idinfo.get("sub"),
            "picture": idinfo.get("picture"),
        }
    except (google_errors.TransportError, requests.exceptions.RequestException, TimeoutError) as exc:
        cause: BaseException | None = exc
        while cause is not None:
            if isinstance(cause, (requests.exceptions.Timeout, TimeoutError)):
                raise GoogleVerificationTimeout from exc
            cause = cause.__cause__
        raise GoogleVerificationUnavailable from exc
    except json.JSONDecodeError as exc:
        raise GoogleVerificationUnavailable from exc
    except (ValueError, jwt.PyJWTError, google_errors.GoogleAuthError):
        return None


def generate_otp_code() -> str:
    """Generate a random 6-digit numeric OTP code."""
    return "".join(secrets.choice("0123456789") for _ in range(6))


def create_otp_session_token(email: str, user_id: str) -> str:
    """Create a temporary 10-minute JWT token for verifying 2FA OTP."""
    settings = get_settings()
    if not settings.JWT_SECRET_KEY:
        raise AuthServiceUnavailable("JWT secret key is not configured.")

    expires_at = datetime.now(timezone.utc) + timedelta(minutes=10)
    payload = {
        "sub": str(user_id),
        "email": email.strip().lower(),
        "scope": "otp_pending",
        "exp": expires_at,
    }
    return jwt.encode(
        payload,
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )


def verify_otp_session_token(token: str) -> dict | None:
    """Verify an OTP session token and extract user details if valid."""
    settings = get_settings()
    if not settings.JWT_SECRET_KEY:
        raise AuthServiceUnavailable("JWT secret key is not configured.")

    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
        )
        if payload.get("scope") != "otp_pending":
            return None
        if not isinstance(payload.get("sub"), str) or not payload["sub"].strip():
            return None
        if not isinstance(payload.get("email"), str) or not payload["email"].strip():
            return None
        return {
            "user_id": payload["sub"],
            "email": payload.get("email"),
        }
    except (jwt.PyJWTError, ValueError, TypeError):
        return None

