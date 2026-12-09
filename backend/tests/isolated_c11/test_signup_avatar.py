"""T002/T012: actual selected auth handlers, isolated SQLite and mocked Storage, no app startup."""
import ast
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import sqlite3
import sys
import types
from uuid import uuid4
from unittest.mock import MagicMock

import httpx
import jwt
import pytest

if not any(a.startswith("--confcutdir=") and "isolated_c11" in a for a in sys.argv):
    pytest.skip("Run separately with --confcutdir=tests/isolated_c11.",allow_module_level=True)

path=Path(__file__).resolve().parents[1]/"isolated_c71/test_admin_transactions.py"
tree=ast.parse(path.read_text(encoding="utf-8"))
tree.body=[n for n in tree.body if not (isinstance(n,ast.If) and "pytest.skip(" in ast.unparse(n))]
helpers=types.ModuleType("_signup_avatar_helpers")
helpers.__file__=str(path)
sys.modules[helpers.__name__]=helpers
exec(compile(tree,str(path),"exec"),helpers.__dict__)
qa=helpers.qa
from fastapi import APIRouter, BackgroundTasks, Depends, FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from app.auth import avatar_storage
from app.auth.password import hash_password, verify_password
from app.auth.schemas import SignupRequest, SignupResponse, UserResponse
from app.auth.dependencies import get_current_user_id
from app.rate_limit import rate_limit
from app import rate_limit as limits
from psycopg.errors import UniqueViolation

pg=helpers.pg
auth=types.ModuleType("_actual_signup_avatar")
auth.__dict__.update(globals())
auth.router=APIRouter(prefix="/auth")
auth.get_connection=helpers.forbidden
auth.AvatarStorageError=avatar_storage.AvatarStorageError
auth.upload_avatar=auth.delete_avatar=auth.get_signed_avatar_url=helpers.forbidden
auth.create_access_token=lambda user: "isolated-token"
auth._create_email_verification_link=helpers.forbidden
auth._dispatch_verification_email=helpers.forbidden
source=Path(__file__).resolve().parents[2]/"app/auth/router.py"
tree=ast.parse(source.read_text(encoding="utf-8"))
route_class=next(n for n in tree.body if isinstance(n,ast.ClassDef) and n.name=="_SignupValidationRoute")
exec(compile(ast.Module(body=[route_class],type_ignores=[]),str(source),"exec"),auth.__dict__)
auth.router=APIRouter(prefix="/auth",route_class=auth._SignupValidationRoute)
nodes=[n for n in tree.body if (isinstance(n,(ast.FunctionDef,ast.AsyncFunctionDef)) and n.name in {
    "signup","update_current_user_avatar","_profile_response"}) or
    (isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id in {"AVATAR_MAX_BYTES","AVATAR_TYPES"} for t in n.targets))]
exec(compile(ast.Module(body=nodes,type_ignores=[]),str(source),"exec"),auth.__dict__)


def call(qa,path,content,content_type="application/json",user="a",length=None):
    headers=[(b"host",b"asgi.test"),(b"content-type",content_type.encode())]
    if user:
        token=jwt.encode({"sub":user},helpers.KEY,algorithm="HS256")
        headers.append((b"authorization",f"Bearer {token}".encode()))
    if length is not None: headers.append((b"content-length",str(length).encode()))
    body=json.dumps(content).encode() if isinstance(content,dict) else content
    messages=[]
    async def receive(): return {"type":"http.request","body":body,"more_body":False}
    async def send(message): messages.append(message)
    coro=qa.app({"type":"http","asgi":{"version":"3.0"},"http_version":"1.1","method":"POST" if path.endswith("signup") else "PUT",
        "scheme":"http","path":path,"raw_path":path.encode(),"query_string":b"","root_path":"","headers":headers,
        "server":("asgi.test",80),"client":("qa",0)},receive,send)
    try: coro.send(None)
    except StopIteration: pass
    else:
        coro.close()
        raise AssertionError("Unexpected external async I/O")
    start=next(m for m in messages if m["type"]=="http.response.start")
    return httpx.Response(start["status"],content=b"".join(m.get("body",b"") for m in messages if m["type"]=="http.response.body"))


@pytest.fixture(autouse=True)
def setup(qa,monkeypatch):
    monkeypatch.setattr(limits,"get_settings",lambda:types.SimpleNamespace(RATE_LIMIT_ENABLED=False,REDIS_URL=""))
    monkeypatch.setattr(auth,"get_connection",helpers.repository.get_connection)
    with sqlite3.connect(qa.path) as db:
        for column in ("phone TEXT","password_hash TEXT","avatar_path TEXT","created_at TIMESTAMP","updated_at TIMESTAMP"):
            db.execute("ALTER TABLE users ADD COLUMN "+column)
        db.execute("UPDATE users SET avatar_path=user_id||'/old.png',created_at='2035-01-01 00:00:00',updated_at='2035-01-01 00:00:00'")
    qa.app=FastAPI()
    qa.app.include_router(auth.router)
    qa.objects={"a/old.png":b"old-a","b/old.png":b"old-b"}
    qa.uploaded=[]
    qa.deleted=[]
    def upload(path,content,mime):
        qa.uploaded.append(path)
        qa.objects[path]=content
    def delete(path):
        qa.deleted.append(path)
        qa.objects.pop(path,None)
    monkeypatch.setattr(auth,"upload_avatar",upload)
    monkeypatch.setattr(auth,"delete_avatar",delete)
    monkeypatch.setattr(auth,"get_signed_avatar_url",lambda path:"https://storage.invalid/"+path)


BASE={"full_name":"QA","email":"qa@example.invalid"}
PNG=b"\x89PNG\r\n\x1a\ncontent"


@pytest.mark.parametrize("password",[""," "," "*8,"\t\n\r "*3,"\u2003"*8,"short","a"*129])
def test_t002_invalid_password_422_before_db_or_hash(qa,monkeypatch,password):
    monkeypatch.setattr(auth,"get_connection",helpers.forbidden)
    monkeypatch.setattr(auth,"hash_password",helpers.forbidden)
    response=call(qa,"/auth/signup",{**BASE,"password":password})
    assert response.status_code==422
    assert any("password" in error["loc"] for error in response.json()["detail"])


@pytest.mark.parametrize("password",["abcdefgh","a"*128,"  valid-password  ","\tvalid-pass\n"])
def test_t002_valid_password_is_not_trimmed_and_real_hash_verifies(password):
    payload=SignupRequest(**BASE,password=password)
    assert payload.password==password
    hashed=hash_password(payload.password)
    assert hashed!=password and verify_password(password,hashed)
    if password!=password.strip(): assert not verify_password(password.strip(),hashed)


@pytest.mark.parametrize("patch",[{"email":"bad"},{"full_name":" "},{"phone":"abc"}])
def test_t002_existing_account_validation_stays_422(qa,patch):
    assert call(qa,"/auth/signup",{**BASE,"password":"valid-password",**patch}).status_code==422


@pytest.mark.parametrize("data",[{**BASE,"password":"short"},{**BASE,"password":"valid-password","email":"bad"},
    {**BASE,"password":"valid-password","full_name":" "},{**BASE,"password":{"secret":"invalid-type-password"}},
    [{**BASE,"password":"invalid-body-password"}]])
def test_t002_validation_error_does_not_echo_password(qa,data):
    content=json.dumps(data).encode()
    response=call(qa,"/auth/signup",content)
    assert response.status_code==422
    assert all("input" not in error for error in response.json()["detail"])


def test_t002_valid_signup_hashes_exact_password_and_returns_no_credentials(qa,monkeypatch):
    password="  actual-password-with-spaces  "
    now=datetime.now(timezone.utc)
    db=MagicMock()
    db.__enter__.return_value=db
    cursor=db.cursor.return_value.__enter__.return_value
    cursor.fetchone.side_effect=[None,("new-user","QA","qa@example.invalid",None,"USER","ACTIVE",now,now)]
    monkeypatch.setattr(auth,"get_connection",lambda:db)
    response=call(qa,"/auth/signup",{**BASE,"password":password})
    assert response.status_code==201,response.text
    insert=next(call for call in cursor.execute.call_args_list if "INSERT INTO public.users" in call.args[0])
    hashed=insert.args[1][3]
    assert hashed!=password and verify_password(password,hashed)
    assert not verify_password(password.strip(),hashed)
    assert response.json()["user"]["user_id"]=="new-user"
    assert password not in response.text and hashed not in response.text
    assert "password" not in response.json()["user"] and "password_hash" not in response.json()["user"]
    assert db.commit.called


def metadata(qa):
    with sqlite3.connect(qa.path) as db:
        return db.execute("SELECT user_id,avatar_path,updated_at FROM users ORDER BY user_id").fetchall()


@pytest.mark.parametrize("failure",["update","commit"])
@pytest.mark.parametrize("user",["a","b"])
def test_t012_sql_failure_rolls_back_and_deletes_only_new_object(qa,monkeypatch,failure,user):
    before=metadata(qa)
    original=pg.SQLiteCursorWrapper.execute
    rolled_back=[]
    rollback=pg.SQLiteConnectionWrapper.rollback
    def record_rollback(db): rolled_back.append(True); rollback(db)
    monkeypatch.setattr(pg.SQLiteConnectionWrapper,"rollback",record_rollback)
    def execute(cursor,sql,args=None):
        if "SET avatar_path" in sql and failure=="update":
            raise sqlite3.OperationalError("private SQL failure")
        return original(cursor,sql,args)
    monkeypatch.setattr(pg.SQLiteCursorWrapper,"execute",execute)
    if failure=="commit":
        monkeypatch.setattr(pg.SQLiteConnectionWrapper,"commit",lambda db: (_ for _ in ()).throw(sqlite3.OperationalError("private commit failure")))
    response=call(qa,"/auth/me/avatar",PNG,"image/png",user)
    assert response.status_code==500
    assert "private" not in response.text
    assert rolled_back
    assert metadata(qa)==before
    assert len(qa.uploaded)==1 and qa.uploaded[0].startswith(user+"/")
    assert qa.deleted==qa.uploaded
    assert qa.objects=={"a/old.png":b"old-a","b/old.png":b"old-b"}


def test_t012_success_commits_before_removing_previous_owned_avatar(qa,monkeypatch):
    delete=auth.delete_avatar
    def after_commit(path):
        current=next(row for row in metadata(qa) if row[0]=="a")
        assert current[1]==qa.uploaded[0]
        delete(path)
    monkeypatch.setattr(auth,"delete_avatar",after_commit)
    response=call(qa,"/auth/me/avatar",PNG,"image/png")
    assert response.status_code==200,response.text
    assert qa.deleted==["a/old.png"] and qa.objects["b/old.png"]==b"old-b"
    assert response.json()["avatar_url"].endswith(qa.uploaded[0])
    assert "password_hash" not in response.json()


@pytest.mark.parametrize("mime,content,length,code",[("text/plain",PNG,None,415),("image/png",b"bad",None,400),
    ("image/png",b"",None,400),("image/png",PNG,5*1024*1024+1,413),("image/png",PNG+b"x"*(5*1024*1024),None,413),
    ("image/jpeg",PNG,None,400),("image/webp",b"RIFFbad",None,400)],
    ids=["unsupported-mime", "bad-png", "empty-body", "oversized-header", "oversized-body", "jpeg-mismatch", "bad-webp"])
def test_t012_image_validation_before_storage(qa,mime,content,length,code):
    before=metadata(qa)
    response=call(qa,"/auth/me/avatar",content,mime,length=length)
    assert response.status_code==code
    assert qa.uploaded==qa.deleted==[] and metadata(qa)==before


def test_t012_signed_url_failure_compensates_before_sql_write(qa,monkeypatch):
    before=metadata(qa)
    def fail(path): raise avatar_storage.AvatarStorageUnavailable()
    monkeypatch.setattr(auth,"get_signed_avatar_url",fail)
    assert call(qa,"/auth/me/avatar",PNG,"image/png").status_code==503
    assert qa.deleted==qa.uploaded and metadata(qa)==before


def test_t012_guest_cannot_upload(qa):
    assert call(qa,"/auth/me/avatar",PNG,"image/png",user=None).status_code==401
    assert qa.uploaded==qa.deleted==[]


@pytest.mark.parametrize("mime,content",[("image/jpeg",b"\xff\xd8\xffjpeg"),("image/webp",b"RIFF1234WEBPcontent")])
def test_t012_existing_jpeg_webp_uploads_still_work(qa,mime,content):
    assert call(qa,"/auth/me/avatar",content,mime).status_code==200
    assert qa.uploaded[0] in qa.objects and qa.deleted==["a/old.png"]


def test_t012_failed_update_never_cleans_foreign_legacy_avatar_pointer(qa,monkeypatch):
    with sqlite3.connect(qa.path) as db: db.execute("UPDATE users SET avatar_path='b/old.png' WHERE user_id='a'")
    before=metadata(qa)
    monkeypatch.setattr(pg.SQLiteConnectionWrapper,"commit",lambda db: (_ for _ in ()).throw(sqlite3.OperationalError("failed")))
    assert call(qa,"/auth/me/avatar",PNG,"image/png").status_code==500
    assert qa.deleted==qa.uploaded and all(path.startswith("a/") for path in qa.deleted)
    assert qa.objects["b/old.png"]==b"old-b" and metadata(qa)==before
