import asyncio
import json
import zipfile
from io import BytesIO

import httpx
import pytest

from app.backend.db import DB, HANDOFF, connect
from app.backend.main import app
from app.backend import narrative
from app.backend.narrative import Story, VALIDATE, audit, build_bundle, mock

SU = "F:61b7bf0a79"
WUTAI = "E:wutai_1079"
BASE = "/api"

def request(method, path, **kwargs):
    async def run():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url="http://testserver") as client:
            return await client.request(method, BASE+path, **kwargs)
    return asyncio.run(run())

@pytest.mark.parametrize(("path","field"),[
    ("/health","status"),("/stats/overview","families"),("/families","items"),
    (f"/families/{SU}","family"),(f"/families/{SU}/members","items"),
    (f"/families/{SU}/tree","nodes"),(f"/families/{SU}/branches","largest_share"),
    (f"/families/{SU}/events?level=network","items"),(f"/families/{SU}/evidence","items"),
    (f"/families/{SU}/chronology","items"),
    ("/persons/3767","person"),("/persons/3767/postings","items"),
    ("/persons/3767/relations?in_family=true","items"),("/persons/3767/events","temporal"),
    ("/events","items"),(f"/events/{WUTAI}","participants"),(f"/events/{WUTAI}/cast","items"),
    (f"/events/{WUTAI}/participants","items"),("/search?q=蘇軾","persons"),
    ("/quality/overview","expansion"),("/quality/families","items"),("/quality/events","levels"),
    ("/consort","summary"),("/evidence/618","quote"),
])
def test_get_contract(path,field):
    response = request("GET",path)
    assert response.status_code == 200
    assert field in response.json()

def test_database_matches_snapshot_and_is_readonly():
    snapshot = json.loads((HANDOFF/"data/json/research_db_stats.json").read_text(encoding="utf-8"))
    with connect() as db:
        for table,count in snapshot["tables"].items():
            assert db.execute(f'SELECT COUNT(*) FROM "{table}"').fetchone()[0] == count
        assert {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='view'")} == set(snapshot["views"])
        import sqlite3
        with pytest.raises(sqlite3.OperationalError,match="readonly"):
            db.execute("CREATE TABLE test_write (id INTEGER)")
    assert DB.name == "research_db.sqlite"

def test_overview_counts():
    data = request("GET","/stats/overview").json()
    assert {k:data[k] for k in ("families","persons","events","text_evidence")} == {
        "families":250,"persons":24387,"events":250,"text_evidence":2199}
    assert [data[k+"_families"] for k in ("core","reserve","candidate")] == [30,56,164]

def test_query_validation_and_not_found():
    for path in ("/families?page=0","/families?page_size=101","/families?sort=random","/events?start_year=900&end_year=800"):
        response = request("GET",path)
        assert response.status_code == 400 and response.json()["error"]["code"] == "BAD_REQUEST"
    response = request("GET","/families/F:absent")
    assert response.status_code == 404 and response.json()["error"]["code"] == "NOT_FOUND"

def test_pagination_filters_and_compare():
    first = request("GET","/families?page_size=3&has_direct=true").json()
    second = request("GET","/families?page=2&page_size=3&has_direct=true").json()
    assert first["total"] == second["total"] and first["total"] > 3
    assert not {f["family_id"] for f in first["items"]} & {f["family_id"] for f in second["items"]}
    assert all(f["n_direct_events"] > 0 for f in first["items"])
    fid = next(r["family_id"] for r in first["items"] if r["family_id"] != SU)
    result = request("GET","/families/compare",params={"ids":SU+","+fid})
    assert result.status_code == 200 and len(result.json()["items"]) == 2

def test_su_family_tree():
    result = request("GET",f"/families/{SU}/tree?max_generations=6").json()
    assert len({n["generation"] for n in result["nodes"]}) >= 3
    assert {"source":"3762","target":"3767","type":"father_son","evidence_id":618} in result["edges"]

def test_tree_has_edges_for_non_su_family():
    result = request("GET","/families/F:692298b216/tree?max_generations=20").json()
    assert len(result["nodes"]) >= 10
    assert len(result["edges"]) >= 10
    assert all(e["type"] == "father_son" for e in result["edges"])
    assert result["warnings"] == []

def test_event_level_and_verified_direct_participation():
    data = request("GET",f"/events/{WUTAI}").json()
    assert {x["person_id"] for x in data["participants"]} >= {3767}
    for name,level in (("direct","直接参与"),("network","网络关联"),("temporal","时间重叠")):
        assert all(x["level"] == level for x in data["families"][name])
    for family in data["families"]["direct"]:
        with connect() as db:
            assert db.execute("""SELECT 1 FROM event_participant p JOIN family_member m USING(person_id)
              WHERE p.event_id=? AND m.family_id=?""",(WUTAI,family["family_id"])).fetchone()

def test_event_graph_is_event_centred_and_other_events_keep_entry():
    graph = request("GET",f"/events/{WUTAI}/graph").json()
    assert graph["available"] is True
    assert graph["event_id"] == WUTAI and graph["event_name"] == "乌台诗案"
    assert graph["counts"] == {"participants":9,"direct_families":2,"network_families":48,
                               "postings":3,"evidence":3,"nodes":19,"edges":23}
    ids = [n["id"] for n in graph["nodes"]]
    assert len(ids) == len(set(ids))
    assert sum(n["type"] == "event" for n in graph["nodes"]) == 1
    assert sum(n["type"] == "person" for n in graph["nodes"]) == 10
    assert sum(n["type"] == "family" for n in graph["nodes"]) == 2
    assert sum(n["type"] == "posting" for n in graph["nodes"]) == 3
    assert sum(n["type"] == "evidence" for n in graph["nodes"]) == 3
    assert sum(e["kind"] == "part" for e in graph["edges"]) == 9
    assert all({"id","label","type","x","y"} <= set(n) for n in graph["nodes"])
    assert all({"id","source","target","label","kind"} <= set(e) for e in graph["edges"])
    assert request("GET",f"/events/{WUTAI}").json()["graph"]["available"] is True

    other = request("GET","/events/E:sui_tang_keju_605/graph").json()
    assert other["available"] is False
    assert other["nodes"] == [] and other["edges"] == []
    assert "入口已预留" in other["message"]
    detail = request("GET","/events/E:sui_tang_keju_605").json()
    assert detail["graph"]["available"] is False

def test_generated_event_graphs_follow_scheme_b():
    direct = request("GET","/events/E:xining_reform/graph").json()
    assert direct["available"] is True and direct["mode"] == "direct"
    assert direct["focus"]
    assert any(n["id"] == "event" and n["label"] == "熙宁变法" for n in direct["nodes"])
    assert sum(e["kind"] == "part" for e in direct["edges"]) >= 8
    assert all(e["kind"] != "candidate" for e in direct["edges"])
    ids = [n["id"] for n in direct["nodes"]]
    assert len(ids) == len(set(ids))
    assert direct["counts"]["nodes"] == len(direct["nodes"])
    assert direct["counts"]["edges"] == len(direct["edges"])

    evidence = request("GET","/events/E:tang_xuanwu_626/graph").json()
    assert evidence["available"] is True and evidence["mode"] == "evidence"
    assert evidence["counts"]["participants"] == 0
    assert all(e["kind"] != "part" for e in evidence["edges"])
    assert any(e["kind"] == "evidence" for e in evidence["edges"])

    import json
    from app.backend.db import DB
    generated = json.loads((DB.parent / "event_graphs.json").read_text(encoding="utf-8"))
    assert len(generated["events"]) == 69
    usage = json.loads((DB.parent / "event_graph_llm_usage.json").read_text(encoding="utf-8"))
    assert usage["targets"] == 69 and usage["status_counts"].get("ok", 0) == 69

def test_search_accepts_both_scripts():
    for name in ("苏轼","蘇軾","子瞻"):
        hits = request("GET","/search",params={"q":name}).json()
        assert 3767 in [x["person_id"] for x in hits["persons"]]

def test_suggest_and_empty_picker_defaults():
    for kind,field in (("families","families"),("persons","persons"),("events","events")):
        data = request("GET","/suggest",params={"kind":kind,"limit":6}).json()
        assert data[field] and len(data[field]) <= 6
    assert request("GET","/suggest",params={"kind":"events","limit":6}).json()["events"][0]["event_id"]

def test_parse_and_link():
    result = request("POST","/text/parse",json={"text":"元丰二年，苏东坡遇乌台诗案。有一人曰甄无籍，叩门。",
                                                 "source_title":"《宋史·苏轼传》"}).json()
    assert 3767 in {x["person_id"] for x in result["persons"]}
    assert WUTAI in {x["event_id"] for x in result["events"]}
    assert "甄无籍" in {x["text"] for x in result["unlinked"]}
    assert result["source_title"] == "《宋史·苏轼传》"
    linked = request("POST","/text/link",json=dict(person_ids=[3767],event_ids=[WUTAI],
                                                    source_title="《宋史·苏轼传》")).json()
    assert linked["evidence"] and linked["paths"][0]["level"] == "直接参与"
    assert linked["source_title"] == "《宋史·苏轼传》"
    oversized = request("POST","/text/parse",json={"text":"字"*20001})
    assert oversized.status_code == 400

def test_quality_events_expose_temporal_candidates():
    data = request("GET","/quality/events").json()
    assert data["items"]
    assert all("temporal_count" in row and "network_count" in row for row in data["items"])

def test_temporal_candidates_are_not_participants():
    data = request("GET","/events/E:sui_tang_keju_605").json()
    assert data["participants"] == []
    assert data["families"]["temporal"]
    assert data["temporal_candidates"]
    candidate = data["temporal_candidates"][0]
    assert {"person_id","office","start_year","end_year","overlap"} <= set(candidate)
    assert candidate["overlap"] >= 0.25

def test_evidence_candidates_are_explicitly_unconfirmed():
    data = request("GET","/events/E:song_qianchun_1165").json()
    assert data["participants"] == []
    assert data["evidence_candidates"]
    candidate = data["evidence_candidates"][0]
    assert {"person_id","evidence_id","source_title","quote","status"} <= set(candidate)
    assert candidate["status"] == "待确认"

def test_verified_participant_promotion():
    data = request("GET","/events/E:tang_yongzhen_805").json()
    assert 3605 in {p["person_id"] for p in data["participants"]}
    assert any(f["family_id"] == "F:1890a523e1" for f in data["families"]["direct"])

@pytest.mark.parametrize(("task","body"),[
    ("role-inference",dict(mode="inference",event_id=WUTAI,person_id=3767)),
    ("role-inference",dict(mode="evidence",event_id=WUTAI,person_id=3767)),
    ("role-inference",dict(mode="fiction",event_id=WUTAI,person_id=3767)),
    ("roshomon",dict(mode="inference",event_id=WUTAI)),
    ("dialogue",dict(mode="evidence",person_id=3767,question="你如何看待乌台诗案？")),
    ("family-chronicle",dict(mode="evidence",family_id=SU)),
    ("counterfactual",dict(mode="fiction",event_id=WUTAI,change="苏轼未贬黄州")),
    ("scene",dict(mode="fiction",event_id=WUTAI,scene_goal="一封迟到的家信")),
])
def test_narrative_contract(task,body,monkeypatch):
    monkeypatch.delenv("DEEPSEEK_API_KEY",raising=False)
    response = request("POST","/narrative/"+task,json=body)
    assert response.status_code == 200, response.text
    data = response.json()
    VALIDATE.validate(data)
    if task == "roshomon":
        assert all(not c["name"].isdigit() for c in data["cast"])
    bundle = build_bundle(task,Story(**body))
    allowed = {str(e["evidence_id"]) for e in bundle["evidence"]}
    for item in [*data["claims"],*data["cast"]]:
        assert set(item["evidence_ids"]) <= allowed
    for claim in data["claims"]:
        if claim["type"] == "fact":
            assert claim["evidence_ids"]
        if claim["type"] == "inference":
            assert claim["confidence"] is not None
        if body["mode"] == "fiction":
            assert claim["type"] == "fiction" and claim["evidence_ids"] == []
    if task=="role-inference" and body["mode"]=="inference":
        assert {"fact","inference"} <= {c["type"] for c in data["claims"]}
        assert "1" in {i for c in data["claims"] for i in c["evidence_ids"]}

def test_provider_output_whitelist():
    body = Story(mode="inference",event_id=WUTAI,person_id=3767)
    bundle = build_bundle("role-inference",body)
    raw = mock("role-inference",body,bundle)
    raw["claims"][0]["evidence_ids"] = ["1000000"]
    raw["claims"][0]["text"] = "伪造史料。"
    data = audit(raw,body,bundle)
    assert "1000000" not in json.dumps(data)
    assert "伪造史料" not in data["narrative"]
    assert any("证据包之外" in warning for warning in data["warnings"])

def test_fiction_story_has_substance(monkeypatch):
    monkeypatch.delenv("DEEPSEEK_API_KEY",raising=False)
    response = request("POST","/narrative/scene",json={"mode":"fiction","event_id":WUTAI,"scene_goal":"黄州江边夜谈"})
    assert response.status_code == 200
    data = response.json()
    assert len(data["claims"]) >= 3
    assert sum(len(c["text"]) for c in data["claims"]) >= 300

def test_provider_retries_invalid_output(monkeypatch):
    body = Story(mode="inference",event_id=WUTAI,person_id=3767,focus="政治")
    candidate = mock("role-inference",body,build_bundle("role-inference",body))
    calls = []
    async def fake(client,key,system,context,max_tokens):
        calls.append(json.loads(context))
        return candidate if len(calls)>1 else {}
    monkeypatch.setenv("DEEPSEEK_API_KEY","test-key")
    monkeypatch.setattr(narrative,"deepseek_json",fake)
    response = request("POST","/narrative/role-inference",json=body.model_dump())
    assert len(calls) == 2
    assert calls[0]["evidence_bundle"]["event"]["event_id"] == WUTAI
    assert response.status_code == 200
    VALIDATE.validate(response.json())

def test_lisheng_jingyuan_role(monkeypatch):
    monkeypatch.delenv("DEEPSEEK_API_KEY",raising=False)
    result = request("POST","/narrative/role-inference",json=dict(event_id="E:tang_jingyuan_783",person_id=3529))
    assert result.status_code == 200
    assert result.json()["cast"][0]["role_type"] == "military_leader"

def test_export_checks_fact_against_source():
    body = Story(mode="evidence",event_id=WUTAI,person_id=3767)
    result = mock("role-inference",body,build_bundle("role-inference",body))
    response = request("POST","/export/story?format=md",json=result)
    assert response.status_code == 200 and "引用" in response.text
    result["claims"][0]["text"] = "已替换为未获证据支持的内容。"
    assert request("POST","/export/story",json=result).status_code == 400

def test_consort_and_export():
    result = request("GET","/consort").json()
    assert result["summary"]["consort"]["n"] == 3
    assert result["summary"]["tang_non_consort"]["n"] == 12
    assert any("仅 3 家" in text for text in result["warnings"])
    archive = request("GET",f"/export/family/{SU}.csv")
    with zipfile.ZipFile(BytesIO(archive.content)) as out:
        assert set(out.namelist()) == {"members.csv","postings.csv","events.csv","evidence.csv"}

def test_expansion_membership_and_review_coverage():
    result = request("GET","/quality/overview").json()
    assert len(result["expansion"]) == 50
    assert sum(row["event_coverage"].get("direct_confirmed",0)>0 for row in result["expansion"]) == 2
