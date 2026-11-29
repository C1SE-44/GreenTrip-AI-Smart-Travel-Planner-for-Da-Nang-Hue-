"""Real collection SQL on temporary SQLite; PG account-lock contract checked separately."""
import ast
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sqlite3
import sys
import threading
import types
from uuid import UUID, uuid4

import pytest

if not any(a.startswith("--confcutdir=") and "isolated_t029" in a for a in sys.argv):
    pytest.skip("Run separately with --confcutdir=tests/isolated_t029.",allow_module_level=True)
path=Path(__file__).resolve().parents[1]/"isolated_t032_t068/test_saved_routing_safety.py"
tree=ast.parse(path.read_text(encoding="utf-8"))
tree.body=[n for n in tree.body if not (isinstance(n,ast.If) and "pytest.skip(" in ast.unparse(n))]
helpers=types.ModuleType("_collection_names_helpers")
helpers.__file__=str(path)
sys.modules[helpers.__name__]=helpers
exec(compile(tree,str(path),"exec"),helpers.__dict__)
qa,setup=helpers.qa,helpers.setup
collections=helpers.collections
A,B=helpers.A,helpers.B

def call(qa,name,*,cid=None,user=A):
    return helpers.call(qa.app,"/saved-places/collections"+(f"/{cid}" if cid else ""),{"name":name},user=user,method="PATCH" if cid else "POST")

def names(qa):
    with sqlite3.connect(qa.path) as db:
        return db.execute("SELECT collection_id,user_id,name,is_default FROM saved_place_collections ORDER BY collection_id").fetchall()

@pytest.mark.parametrize("name",[""," ","\t\n","a"*81])
def test_invalid_names_422_no_change(qa,name):
    cid=call(qa,"QA").json()["collection_id"]
    before=names(qa)
    assert call(qa,name).status_code==422
    assert call(qa,name,cid=cid).status_code==422
    assert names(qa)==before

@pytest.mark.parametrize("original,duplicate",[(" Weekend ","weekEND"),("HuẾ","  huế  "),("Straße","STRASSE")])
def test_create_duplicate_casefold_trim_is_409_per_account(qa,original,duplicate):
    assert call(qa,original).status_code==201
    before=names(qa)
    assert call(qa,duplicate).status_code==409
    assert names(qa)==before
    assert call(qa,duplicate,user=B).status_code==201

def test_rename_noop_collision_ownership_and_default_protection(qa):
    one=call(qa,"One").json()["collection_id"]
    two=call(qa,"Two").json()["collection_id"]
    assert call(qa," one ",cid=one).status_code==200
    before=names(qa)
    assert call(qa,"ONE",cid=two).status_code==409
    assert call(qa,"New",cid=one,user=B).status_code==404
    assert names(qa)==before
    default=next(row[0] for row in names(qa) if row[3])
    assert helpers.call(qa.app,f"/saved-places/collections/{default}",method="DELETE").status_code==409
    assert call(qa," địa ĐIỂM của TÔI ").status_code==409
    assert call(qa,"One",cid=default).status_code==409

@pytest.mark.parametrize("rename",[False,True])
def test_concurrent_requests_allow_only_one_target_name(qa,rename):
    ids=[call(qa,name).json()["collection_id"] for name in ("One","Two")]
    barrier=threading.Barrier(2)
    def worker(i):
        barrier.wait(timeout=3)
        try:
            if rename: collections.rename_collection(UUID(A),UUID(ids[i])," Concurrent ".strip() if i else "concurrent")
            else: collections.create_collection(UUID(A),"Concurrent" if i else " concurrent ")
            return "ok"
        except collections.DuplicateCollectionNameError: return "conflict"
    with ThreadPoolExecutor(2) as pool:
        futures=[pool.submit(worker,i) for i in range(2)]
        results=[f.result(timeout=8) for f in futures]
    assert sorted(results)==["conflict","ok"]
    assert len([r for r in names(qa) if r[2].strip().casefold()=="concurrent"])==1

def test_legacy_duplicates_preserved_and_can_be_explicitly_repaired(qa):
    one=call(qa,"Legacy").json()["collection_id"]
    other=str(uuid4())
    with sqlite3.connect(qa.path) as db:
        db.execute("INSERT INTO saved_place_collections(collection_id,user_id,name) VALUES(?,?,?)",(other,A," LEGACY "))
    before=names(qa)
    assert helpers.call(qa.app,"/saved-places/collections",method="GET").status_code==200
    assert call(qa,"legacy").status_code==409
    assert names(qa)==before
    assert call(qa,"Fixed",cid=other).status_code==200
    assert any(r[0]==one and r[2]=="Legacy" for r in names(qa))

def test_missing_default_legacy_name_collision_is_recoverable_without_deletion(qa):
    cid=str(uuid4())
    with sqlite3.connect(qa.path) as db:
        db.execute("INSERT INTO saved_place_collections(collection_id,user_id,name) VALUES(?,?,?)",(cid,A,"ĐỊA ĐIỂM CỦA TÔI"))
    before=names(qa)
    assert helpers.call(qa.app,"/saved-places/collections",method="GET").status_code==409
    assert names(qa)==before
    assert call(qa,"Old collection",cid=cid).status_code==200
    assert helpers.call(qa.app,"/saved-places/collections",method="GET").status_code==200
    assert len(names(qa))==2

def test_pg_name_lock_contract_and_unique_check_order(qa,monkeypatch):
    events=[]
    class Connection:
        sql=""
        def __enter__(self): return self
        def __exit__(self,*args): pass
        def cursor(self): return self
        def execute(self,sql,args=None):
            self.sql=sql
            events.append(sql)
        def fetchone(self):
            if "FROM public.users" in self.sql:return (A,)
            if "AND is_default" in self.sql:return (str(uuid4()),)
            if "INSERT INTO public.saved_place_collections" in self.sql:return (str(uuid4()),)
            return None
        def fetchall(self): return []
        def commit(self):events.append("COMMIT")
    monkeypatch.setattr(collections,"get_connection",Connection)
    collections.create_collection(UUID(A),"QA")
    assert events[0]=="SET TRANSACTION ISOLATION LEVEL READ COMMITTED"
    assert "FROM public.users" in events[1] and events[1].endswith("FOR UPDATE")
    check=next(i for i,sql in enumerate(events) if "SELECT collection_id, name" in sql)
    insert=next(i for i,sql in enumerate(events) if "INSERT INTO public.saved_place_collections" in sql)
    assert 1<check<insert<len(events)-1 and events[-1]=="COMMIT"

def test_create_and_rename_serialize_on_same_account_lock(qa):
    cid=call(qa,"Original").json()["collection_id"]
    barrier=threading.Barrier(2)
    def worker(rename):
        barrier.wait(timeout=3)
        try:
            if rename: collections.rename_collection(UUID(A),UUID(cid),"Target")
            else: collections.create_collection(UUID(A)," TARGET ")
            return "ok"
        except collections.DuplicateCollectionNameError: return "conflict"
    with ThreadPoolExecutor(2) as pool:
        results=[f.result(timeout=8) for f in [pool.submit(worker,False),pool.submit(worker,True)]]
    assert sorted(results)==["conflict","ok"]
    assert sum(r[2].strip().casefold()=="target" for r in names(qa))==1

def test_automatic_default_creation_uses_same_name_policy(qa):
    barrier=threading.Barrier(2)
    def worker(save):
        barrier.wait(timeout=3)
        if save:
            return helpers.saved.save_place(UUID(A),UUID(helpers.ACTIVE))
        try: collections.create_collection(UUID(A)," ĐỊA ĐIỂM CỦA TÔI ")
        except collections.DuplicateCollectionNameError: return "conflict"
    with ThreadPoolExecutor(2) as pool:
        results=[f.result(timeout=8) for f in [pool.submit(worker,True),pool.submit(worker,False)]]
    assert results==[True,"conflict"]
    assert len(names(qa))==1 and names(qa)[0][3]
