from collections import Counter
from functools import lru_cache
import json
from statistics import mean
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query

from .db import (CC, TC, EVENT_WARNING, SAMPLE_WARNING, LEVELS, PERSON_ALIASES, Page, Size, DB, HANDOFF,
                 connect, filters, like, one, paged, required, rows)

api = APIRouter()
FAMILY = """SELECT f.family_id,f.label,f.surname,f.addr,f.dynasty,f.n_persons,f.n_officials,
f.n_generations_with_official,f.central_share,f.yin_share,f.kin_recommend,f.co_tenure_max,
f.n_direct_events,f.n_events_total,q.tier,q.core_rank,q.quality_score,q.n_subfamilies,
m.yin_status,m.recommend_status
FROM family f JOIN family_quality q USING(family_id) LEFT JOIN family_metric_quality m USING(family_id)"""
SORTS = dict(officials="f.n_officials", persons="f.n_persons", generations="f.n_generations_with_official",
             central_share="f.central_share", direct_events="f.n_direct_events", quality="q.quality_score",
             yin_share="f.yin_share", events="f.n_events_total", rank="q.core_rank")
Tier = Literal["core", "reserve", "candidate"]
Level = Literal["direct", "network", "temporal", "all"]
NonNegative = Annotated[int, Query(ge=0)]

# Participants who are not in the family-member table are stored with a numeric
# fallback name. These curated display names keep the event page readable while
# preserving the original person_id for links and audits.
PARTICIPANT_NAMES = {
    217: "张方平", 333: "章惇", 1097: "李定", 1309: "吕惠卿", 1483: "舒亶",
    1647: "蔡确", 1649: "蔡京", 1960: "吴充", 3043: "秦观", 3326: "韩侂胄",
    3336: "何正臣", 7376: "王诜", 8089: "刘挚", 31222: "杨贵妃", 93104: "李愬",
    93663: "武则天", 444817: "韦后", 444834: "武承嗣",
}

def _fix_participant_names(items):
    for item in items:
        name = item.get("name")
        if name is None or str(name) == str(item.get("person_id")):
            item["name"] = PARTICIPANT_NAMES.get(item.get("person_id"), name)
    return items

def family_record(fid):
    return required(one("SELECT * FROM family WHERE family_id=?", (fid,)), "family")

def person_record(pid):
    return required(one("""SELECT m.*,f.label AS family_label,f.dynasty AS dynasty_label,f.addr
                          FROM family_member m JOIN family f USING(family_id)
                          WHERE person_id=? ORDER BY f.family_id LIMIT 1""", (pid,)), "person")

def event_record(eid):
    return required(one("SELECT * FROM event WHERE event_id=?", (eid,)), "event")

@api.get("/health")
def health():
    one("SELECT COUNT(*) FROM meta")
    return dict(status="ok", db=DB.name, version="2026-11-28")

@api.get("/stats/overview")
def overview():
    tables = dict(families="family", persons="family_member", postings="posting", events="event",
                  event_participants="event_participant", text_evidence="text_evidence",
                  family_events="family_event", subfamilies="subfamily", candidate_pool="family_candidate")
    with connect() as conn:
        result = {key:conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] for key, table in tables.items()}
    result.update({f"{r['tier']}_families":r["count"] for r in rows(
        "SELECT tier,COUNT(*) AS count FROM family_quality GROUP BY tier")})
    result["dynasties"] = rows("SELECT dynasty,COUNT(*) AS count FROM family GROUP BY dynasty ORDER BY count DESC")
    return result

@api.get("/families")
def families(q: str = "", dynasty: str | None = None, surname: str | None = None,
             addr: str | None = None, tier: Tier | None = None, has_direct: bool | None = None,
             has_subfamily: bool | None = None, min_officials: NonNegative | None = None,
             max_officials: NonNegative | None = None, sort: str = "quality",
             order: Literal["asc", "desc"] = "desc", page: Page = 1, page_size: Size = 20):
    if sort not in SORTS or (min_officials is not None and max_officials is not None and min_officials > max_officials):
        raise HTTPException(400, "排序字段或官员数范围无效")
    term = like(CC.convert(q.strip()))
    sql, args = filters(FAMILY, [
        ("(f.label LIKE ?1 ESCAPE '!' OR f.surname LIKE ?1 ESCAPE '!' OR f.addr LIKE ?1 ESCAPE '!')", term if q.strip() else None),
        ("f.dynasty=?", dynasty), ("f.surname=?", CC.convert(surname) if surname else None),
        ("f.addr LIKE ? ESCAPE '!'", like(CC.convert(addr)) if addr else None), ("q.tier=?", tier),
        ("(f.n_direct_events>0)=?", has_direct), ("(q.n_subfamilies>0)=?", has_subfamily),
        ("f.n_officials>=?", min_officials), ("f.n_officials<=?", max_officials)])
    column = SORTS[sort]
    return paged(sql + f" ORDER BY {column} IS NULL,{column} {order},f.family_id", args, page, page_size)

@api.get("/families/compare")
def compare(ids: str):
    keys = list(dict.fromkeys(ids.split(",")))
    if not 2 <= len(keys) <= 4 or not all(keys):
        raise HTTPException(400, "请选择 2–4 个不同家族")
    items = [required(one(FAMILY + " WHERE f.family_id=?", (key,)), "family") for key in keys]
    metrics = ["n_persons","n_officials","n_generations_with_official","central_share","yin_share","kin_recommend",
               "n_direct_events","n_subfamilies","quality_score"]
    for item in items:
        if item["yin_status"] in (None, "missing"):
            record = one("SELECT COUNT(*) AS n FROM entry WHERE family_id=?", (item["family_id"],))
            if not record["n"]:
                item["yin_share"] = None
    differences = {key: max(values) - min(values) if len(values) >= 2 else None
                   for key in metrics if (values := [item[key] for item in items if item[key] is not None])}
    return dict(items=items, differences=differences, warnings=["层级和证据覆盖存在差异，指标用于描述性比较。"])

@lru_cache
def expansion_ids():
    manifest = HANDOFF / "data" / "json" / "expansion_batch1.json"
    batch = json.loads(manifest.read_text(encoding="utf-8-sig"))
    return frozenset(item["family_id"] for item in batch["families"])

def family_warnings(fid, family):
    warnings = [EVENT_WARNING, "中央占比与恩荫均为代理指标，覆盖受原始记录限制。"]
    if fid in expansion_ids():
        warnings.append("该家族属于扩族首批，事件证据覆盖有限。")
    if family["consort_group"]:
        warnings.append(SAMPLE_WARNING)
    return warnings

@api.get("/families/{fid}/branches")
def branches(fid: str, page: Page = 1, page_size: Size = 20):
    f = family_record(fid)
    result = paged("SELECT s.*,1.0*s.n_persons/NULLIF(?,0) AS share FROM subfamily s WHERE family_id=? ORDER BY n_persons DESC,subfamily_id",
                   (f["n_persons"], fid), page, page_size)
    result["largest_share"] = one("SELECT 1.0*MAX(n_persons)/NULLIF(?,0) AS share FROM subfamily WHERE family_id=?",
                                  (f["n_persons"], fid))["share"]
    return result

def member_query(fid, generation=None, branch_id=None, official_only=False):
    if branch_id:
        required(one("SELECT 1 FROM subfamily WHERE family_id=? AND subfamily_id=?", (fid, branch_id)), "branch")
    return filters("SELECT m.* FROM family_member m", [
        ("m.family_id=?", fid), ("m.generation=?", generation),
        ("EXISTS(SELECT 1 FROM subfamily_member s WHERE s.person_id=m.person_id AND s.subfamily_id=?)", branch_id),
        ("m.is_official=?", 1 if official_only else None)])

@api.get("/families/{fid}/members")
def members(fid: str, generation: int | None = None, branch_id: str | None = None,
            official_only: bool = False, page: Page = 1, page_size: Size = 20):
    family_record(fid)
    sql, args = member_query(fid, generation, branch_id, official_only)
    return paged(sql + " ORDER BY generation IS NULL,generation,is_official DESC,person_id", args, page, page_size)

@api.get("/families/{fid}/events")
def family_events(fid: str, level: Level = "all", domain: str | None = None,
                  page: Page = 1, page_size: Size = 20):
    family_record(fid)
    sql, args = filters("""SELECT fe.*,e.name,e.domain,e.start_year,e.end_year,
        COALESCE(r.review_status,x.review_status) AS review_status, COALESCE(r.review_note,x.review_note) AS review_note
        FROM family_event fe JOIN event e USING(event_id) LEFT JOIN event_link_review r USING(family_id,event_id)
        LEFT JOIN expansion_event_review x USING(family_id,event_id)""",
        [("fe.family_id=?", fid), ("fe.level=?", LEVELS.get(level)), ("e.domain=?", domain)])
    return paged(sql + " ORDER BY e.start_year,e.event_id", args, page, page_size)

@api.get("/families/{fid}/evidence")
def family_evidence(fid: str, quote_type: Literal["direct", "paraphrase", "chronology"] | None = None,
                    min_confidence: float | None = Query(None, ge=0, le=1), page: Page = 1, page_size: Size = 20):
    family_record(fid)
    sql, args = filters("SELECT * FROM v_family_text_evidence",
                        [("family_id=?", fid), ("quote_type=?", quote_type), ("confidence>=?", min_confidence)])
    return paged(sql + " ORDER BY quote_type='chronology',evidence_id", args, page, page_size)

@api.get("/families/{fid}/tree")
def tree(fid: str, max_generations: int = Query(6, ge=1, le=100), min_generation: int | None = None,
         branch_id: str | None = None, official_only: bool = False):
    family_record(fid)
    sql, args = member_query(fid, branch_id=branch_id, official_only=official_only)
    first = min_generation
    if first is None:
        first = one("SELECT MIN(generation) AS first FROM (" + sql + ")", args)["first"] or 0
    selected = rows(sql + """ AND (m.generation>=? AND m.generation<? OR m.generation IS NULL)
                          ORDER BY generation IS NULL,generation,is_official DESC,person_id LIMIT 401""",
                    (*args, first, first + max_generations))
    branch_map = {}
    for item in rows("""SELECT m.person_id,s.subfamily_id FROM subfamily s JOIN subfamily_member m USING(subfamily_id)
                       WHERE s.family_id=? ORDER BY s.depth DESC,s.n_persons,s.subfamily_id""", (fid,)):
        branch_map.setdefault(item["person_id"], item["subfamily_id"])
    direct = {r["person_id"] for r in rows("SELECT DISTINCT person_id FROM event_participant")}
    nodes = [dict(id=str(r["person_id"]), name=r["name"], generation=r["generation"] if r["generation"] is not None else -1,
                  is_official=bool(r["is_official"]), female=bool(r["female"]),
                  branch_id=branch_id or branch_map.get(r["person_id"]), has_direct_event=r["person_id"] in direct)
             for r in selected[:400]]
    # Parent-child edges are a dedicated table imported from CBDB KIN_DATA.
    # Never infer a relationship from surname or generation alone.
    ids = {r["id"] for r in nodes}
    edges = []
    for row in rows("SELECT parent_id,child_id,evidence_id FROM parent_child WHERE family_id=?", (fid,)):
        if str(row["parent_id"]) in ids and str(row["child_id"]) in ids:
            edges.append(dict(source=str(row["parent_id"]), target=str(row["child_id"]),
                              type="father_son", evidence_id=row["evidence_id"]))
    warnings = []
    if not edges:
        warnings.append("该家族暂无已核实父子连线；节点按数据库代际展示。")
    if len(selected) > 400:
        warnings.append("当前窗口显示前 400 位成员，请缩小代际或按房支筛选。")
    return dict(nodes=nodes, edges=edges, warnings=warnings, first_generation=first)

@api.get("/families/{fid}")
def family_detail(fid: str):
    f = family_record(fid)
    quality = one("SELECT * FROM family_quality WHERE family_id=?", (fid,))
    metrics = one("SELECT * FROM family_metric_quality WHERE family_id=?", (fid,))
    return dict(family=f, quality=quality, metric_quality=metrics, expansion=fid in expansion_ids(),
                branches=branches(fid)["items"], top_members=members(fid)["items"],
                event_counts={key:f[f"n_{key}_events"] for key in LEVELS},
                evidence_summary={key:quality["n_text_evidence" if key == "total" else f"n_{key}"]
                                  for key in ("total","curated","chronology","generic")},
                warnings=family_warnings(fid, f))

@api.get("/families/{fid}/chronology")
def chronology(fid: str, branch_id: str | None = None, page: Page = 1, page_size: Size = 20):
    family_record(fid)
    sql, args = member_query(fid, branch_id=branch_id)
    return paged("""SELECT generation,MIN(index_year) AS first_year,MAX(index_year) AS last_year,
                 COUNT(*) AS members FROM (""" + sql + """)
                 GROUP BY generation ORDER BY generation IS NULL,generation""", args, page, page_size)

@api.get("/persons/{pid}/postings")
def postings(pid: int, substantive_only: bool = True, central: bool | None = None,
             track: str | None = None, page: Page = 1, page_size: Size = 20):
    person_record(pid)
    sql, args = filters("SELECT * FROM posting", [("person_id=?",pid), ("substantive=?",1 if substantive_only else None),
                                                  ("central=?", central), ("track=?", track)])
    return paged(sql + " ORDER BY start_year IS NULL,start_year,end_year,id", args, page, page_size)

@api.get("/persons/{pid}/relations")
def relations(pid: int, type: str | None = None, in_family: bool | None = None,
              page: Page = 1, page_size: Size = 20):
    person_record(pid)
    base = """WITH edges AS (
      SELECT a.family_id,a.person_id AS source_id,a.assoc_id AS target_id,a.relation_type,
        a.description,a.in_family,'社会关系记录' AS source,NULL AS known_name
      FROM assoc_edge a WHERE a.person_id=?1 OR a.assoc_id=?1
      UNION ALL
      SELECT m.family_id,m.person_id,m.spouse_id,'姻亲',m.relation,m.in_family,'婚姻记录',m.spouse_name
      FROM marriage_edge m WHERE m.person_id=?1 OR m.spouse_id=?1
    ), directed AS (
      SELECT *, CASE WHEN source_id=?1 THEN target_id ELSE source_id END AS related_id FROM edges
    )
    SELECT d.*,COALESCE((SELECT name FROM family_member m WHERE m.person_id=d.related_id ORDER BY family_id LIMIT 1),
                         CASE WHEN d.source_id=?1 THEN d.known_name END) AS related_name
    FROM directed d"""
    sql, args = filters(base, [("1=?",1), ("relation_type=?",type), ("in_family=?",in_family)])
    return paged(sql + " ORDER BY d.relation_type,d.related_id,d.description", [pid,*args], page, page_size)

def participants(eid):
    return _fix_participant_names(rows("""SELECT p.*,COALESCE(m.name,CAST(p.person_id AS TEXT)) AS name,m.family_id,f.label AS family_label
        FROM event_participant p LEFT JOIN family_member m ON m.rowid=(SELECT rowid FROM family_member
        WHERE person_id=p.person_id ORDER BY family_id LIMIT 1) LEFT JOIN family f ON f.family_id=m.family_id
        WHERE p.event_id=? ORDER BY p.role_weight DESC,p.person_id""", (eid,)))

@api.get("/persons/{pid}/events")
def person_events(pid: int, page: Page = 1, page_size: Size = 20):
    p = person_record(pid)
    direct = paged("""SELECT e.event_id,e.name,e.start_year,e.end_year,e.domain,ep.role,ep.certainty,ep.evidence
                      FROM event_participant ep JOIN event e USING(event_id)
                      WHERE person_id=? ORDER BY start_year,e.event_id,ep.role""", (pid,), page, page_size)
    network = paged("""WITH related(id) AS (
          SELECT assoc_id FROM assoc_edge WHERE person_id=?1
          UNION SELECT person_id FROM assoc_edge WHERE assoc_id=?1
          UNION SELECT spouse_id FROM marriage_edge WHERE person_id=?1
          UNION SELECT person_id FROM marriage_edge WHERE spouse_id=?1
        ) SELECT DISTINCT e.event_id,e.name,e.start_year,e.end_year,e.domain
        FROM event e JOIN event_participant ep USING(event_id) JOIN related ON related.id=ep.person_id WHERE 1=1
        AND NOT EXISTS(SELECT 1 FROM event_participant self WHERE self.event_id=e.event_id AND self.person_id=?1)
        ORDER BY e.start_year,e.event_id""", (pid,), page, page_size)
    temporal = paged("""SELECT e.event_id,e.name,e.start_year,e.end_year,e.domain,fe.best_posting
        FROM family_event fe JOIN event e USING(event_id) WHERE fe.family_id=? AND fe.level='时间重叠'
        AND EXISTS(SELECT 1 FROM posting p WHERE p.person_id=? AND p.substantive=1 AND p.start_year IS NOT NULL
          AND p.start_year<=COALESCE(e.end_year,e.start_year) AND COALESCE(p.end_year,p.start_year)>=e.start_year)
        ORDER BY e.start_year,e.event_id""", (p["family_id"],pid), page, page_size)
    return dict(direct=direct["items"], network=network["items"], temporal=temporal["items"],
                totals=dict(direct=direct["total"],network=network["total"],temporal=temporal["total"]),
                page=page,page_size=page_size,warnings=[EVENT_WARNING])

@api.get("/persons/{pid}")
def person_detail(pid: int):
    p = person_record(pid)
    return dict(person=p, family=family_record(p["family_id"]),
                branch=one("""SELECT s.* FROM subfamily_member m JOIN subfamily s USING(subfamily_id)
                  WHERE person_id=? AND family_id=? ORDER BY s.depth DESC,s.n_persons LIMIT 1""",(pid,p["family_id"])),
                postings=postings(pid,page_size=100)["items"], entries=rows("SELECT * FROM entry WHERE person_id=?",(pid,)),
                relations=relations(pid)["items"],
                marriages=rows("SELECT * FROM marriage_edge WHERE person_id=? OR spouse_id=?",(pid,pid)),
                events=person_events(pid),
                evidence=rows("""SELECT * FROM text_evidence WHERE person_id=?
                  ORDER BY quote_type='chronology',year,evidence_id LIMIT 100""",(pid,)),
                warnings=[EVENT_WARNING,"索引年为检索字段。部分任职起止年缺失。"])

EVENT_LIST = """SELECT e.event_id,e.name,e.event_type,e.domain,e.scale,e.start_year,e.end_year,e.place,
 (SELECT COUNT(*) FROM family_event fe WHERE fe.event_id=e.event_id) AS family_count,
 (SELECT COUNT(*) FROM family_event fe WHERE fe.event_id=e.event_id AND fe.level='网络关联') AS network_count,
 (SELECT COUNT(*) FROM family_event fe WHERE fe.event_id=e.event_id AND fe.level='时间重叠') AS temporal_count,
 (SELECT COUNT(DISTINCT p.person_id) FROM event_participant p WHERE p.event_id=e.event_id) AS participant_count
 FROM event e"""
@api.get("/events")
def events(q: str = "", domain: str | None = None, dynasty: str | None = None,
           start_year: int | None = None, end_year: int | None = None, has_participants: bool | None = None,
           page: Page = 1, page_size: Size = 20):
    if start_year is not None and end_year is not None and start_year > end_year:
        raise HTTPException(400,"起始年须小于等于结束年")
    sql,args = filters(EVENT_LIST, [
        ("""(e.name LIKE ?1 ESCAPE '!' OR e.place LIKE ?1 ESCAPE '!' OR
            EXISTS(SELECT 1 FROM event_keyword k WHERE k.event_id=e.event_id AND k.keyword LIKE ?1 ESCAPE '!'))""",like(CC.convert(q)) if q.strip() else None),
        ("e.domain=?",domain), ("COALESCE(e.end_year,e.start_year)>=?",start_year), ("e.start_year<=?",end_year),
        ("(EXISTS(SELECT 1 FROM event_participant p WHERE p.event_id=e.event_id))=?",has_participants),
        ("""EXISTS(SELECT 1 FROM family_event fe JOIN family f USING(family_id)
               WHERE fe.event_id=e.event_id AND f.dynasty=?)""",dynasty)])
    return paged(sql+" ORDER BY e.start_year IS NULL,e.start_year,e.event_id",args,page,page_size)

@api.get("/events/{eid}/cast")
def event_cast(eid: str, page: Page = 1, page_size: Size = 20):
    event_record(eid)
    result = paged("""SELECT * FROM (
      SELECT p.person_id,COALESCE(m.name,CAST(p.person_id AS TEXT)) AS name,m.family_id,f.label AS family_label,
        p.role,p.role_weight,p.certainty,p.evidence,'直接参与' AS level
      FROM event_participant p LEFT JOIN family_member m ON m.rowid=(SELECT rowid FROM family_member
          WHERE person_id=p.person_id ORDER BY family_id LIMIT 1)
        LEFT JOIN family f ON f.family_id=m.family_id WHERE p.event_id=?1
      UNION ALL
      SELECT m.person_id,m.name,m.family_id,f.label,NULL,0,NULL,NULL,fe.level
      FROM family_event fe JOIN family f USING(family_id) JOIN family_member m USING(family_id)
      WHERE fe.event_id=?1 AND m.is_official=1 AND m.index_year BETWEEN fe.best_year-30 AND fe.best_year+30
        AND NOT EXISTS(SELECT 1 FROM event_participant p WHERE p.event_id=?1 AND p.person_id=m.person_id)
    ) ORDER BY role_weight DESC,person_id,role""",(eid,),page,page_size)
    result["items"] = _fix_participant_names(result["items"])
    result.update(participants=participants(eid),warnings=[EVENT_WARNING])
    return result

@api.get("/events/{eid}/participants")
def event_participants(eid: str, page: Page = 1, page_size: Size = 20):
    event_record(eid)
    items = participants(eid)
    return dict(items=items[(page-1)*page_size:page*page_size],total=len(items),page=page,page_size=page_size)

def temporal_candidates(eid, limit=24):
    """People whose substantive posting overlaps the event window.

    These are explicitly candidates, never event participants. Direct
    participants are excluded; one best-overlapping posting per person is kept.
    """
    q = """SELECT m.person_id,m.name,m.family_id,f.label AS family_label,f.dynasty,
                  p.office,p.start_year,p.end_year,p.tier_label,p.central,
                  fe.best_year,fe.score,
                  MIN(1.0,(MIN(COALESCE(p.end_year,p.start_year),COALESCE(e.end_year,e.start_year))
                    -MAX(p.start_year,e.start_year)+1)*1.0
                    /MAX(1,COALESCE(p.end_year,p.start_year)-p.start_year+1)) AS overlap
           FROM event e
           JOIN family_event fe ON fe.event_id=e.event_id AND fe.level='时间重叠'
           JOIN family f ON f.family_id=fe.family_id
           JOIN family_member m ON m.family_id=fe.family_id
           JOIN posting p ON p.person_id=m.person_id
           WHERE e.event_id=? AND p.substantive=1 AND p.start_year IS NOT NULL
             AND MIN(COALESCE(p.end_year,p.start_year),COALESCE(e.end_year,e.start_year))
                 >= MAX(p.start_year,e.start_year)
             AND NOT EXISTS(SELECT 1 FROM event_participant ep
                            WHERE ep.event_id=e.event_id AND ep.person_id=m.person_id)
           ORDER BY overlap DESC,p.start_year,m.person_id LIMIT 200"""
    best = {}
    for row in rows(q, (eid,)):
        best.setdefault(row["person_id"], row)
        if len(best) >= limit:
            break
    return list(best.values())

def evidence_candidates(eid, limit=12):
    """People named in text evidence for an event but absent from participants.

    This is a separate, explicitly unconfirmed layer: the quote may mention the
    person in the event context without recording a role. It must not be
    promoted to event_participant automatically.
    """
    event = event_record(eid)
    terms = [CC.convert(event["name"])]
    terms += [CC.convert(r["keyword"]) for r in rows("SELECT keyword FROM event_keyword WHERE event_id=?", (eid,))]
    terms = [x for x in terms if len(x) >= 2]
    q = """SELECT e.evidence_id,e.person_id,m.name,m.family_id,f.label AS family_label,
                  e.source_title,e.quote,e.quote_type,e.confidence
           FROM text_evidence e
           JOIN family_member m ON m.person_id=e.person_id
           JOIN family f ON f.family_id=m.family_id
           WHERE e.event_id=? AND e.person_id IS NOT NULL
             AND NOT EXISTS(SELECT 1 FROM event_participant p
                            WHERE p.event_id=e.event_id AND p.person_id=e.person_id)
           ORDER BY COALESCE(e.confidence,0) DESC,e.evidence_id"""
    result, seen = [], set()
    for row in rows(q, (eid,)):
        if row["person_id"] in seen:
            continue
        seen.add(row["person_id"])
        quote = (row["quote"] or "").strip()
        # Only keep evidence that actually names the event or one of its keywords;
        # a biography entry linked to an event is not enough by itself.
        if terms and not any(term in CC.convert(quote) for term in terms):
            continue
        if len(quote) > 360:
            quote = quote[:360].rsplit("。", 1)[0] + "…"
        result.append(dict(row, quote=quote, status="待确认"))
        if len(result) >= limit:
            break
    return result

EVENT_GRAPH_SPEC = {
    "E:wutai_1079": {
        "member_ids": [3762, 3767, 1493, 1760],
        "posting_person_id": 3767,
        "posting_ids": [18238, 18155, 18158],
        "evidence_ids": [1, 795, 1083],
        "positions": {
            "event": [1032, 300],
            "family-F:61b7bf0a79": [104, 365], "family-F:6681fb0279": [104, 626],
            "person-3762": [300, 64], "person-3767": [330, 300], "person-1493": [330, 505],
            "person-1097": [790, 98], "person-1483": [954, 50], "person-3336": [1128, 98],
            "person-1960": [802, 520], "person-217": [970, 612], "person-1760": [330, 642],
            "person-7376": [1158, 558],
            "posting-18238": [62, 80], "posting-18155": [62, 170], "posting-18158": [62, 260],
            "evidence-1": [1432, 126], "evidence-795": [1474, 307], "evidence-1083": [1412, 488],
        },
    },
}

@lru_cache(maxsize=1)
def generated_event_graphs():
    path = DB.parent / "event_graphs.json"
    if not path.is_file():
        return {}
    try:
        return json.loads(path.read_text(encoding="utf-8")).get("events", {})
    except (OSError, json.JSONDecodeError):
        return {}

def event_graph(eid):
    """Event-centred graph layer.

    Only events with an explicit graph spec are populated. The remaining events
    keep an entry point with available=False so the UI/API contract is stable
    without inventing graph edges.
    """
    e = event_record(eid)
    spec = EVENT_GRAPH_SPEC.get(eid)
    if not spec:
        generated = generated_event_graphs().get(eid)
        if generated:
            return dict(event_id=eid, event_name=e["name"], available=True,
                        mode=generated.get("mode", "direct"), focus=generated.get("focus", ""),
                        message="以事件为中心：直接参与者、直接家族、关键任职与文本证据；节点可拖动。",
                        nodes=generated.get("nodes", []), edges=generated.get("edges", []),
                        counts=generated.get("counts", {}))
        return dict(event_id=eid, event_name=e["name"], available=False,
                    message="该事件的交互图谱入口已预留；当前覆盖有直接参与者或事件证据的事件，其余事件待补充。",
                    nodes=[], edges=[], counts={})
    event_participants = participants(eid)
    families = rows("""SELECT fe.family_id,fe.score,f.label FROM family_event fe
                       JOIN family f USING(family_id)
                       WHERE fe.event_id=? AND fe.level='直接参与'
                       ORDER BY fe.score DESC,fe.family_id""", (eid,))
    family_ids = {f["family_id"] for f in families}
    members = rows("SELECT person_id,name,family_id,generation FROM family_member WHERE person_id IN (%s)"
                   % ",".join("?" * len(spec["member_ids"])), tuple(spec["member_ids"]))
    postings = rows("SELECT id,office,start_year FROM posting WHERE id IN (%s) AND person_id=? ORDER BY start_year,id"
                    % ",".join("?" * len(spec["posting_ids"])),
                    (*spec["posting_ids"], spec["posting_person_id"]))
    evidence = rows("SELECT evidence_id,source_title,year FROM text_evidence WHERE evidence_id IN (%s) AND event_id=?"
                    % ",".join("?" * len(spec["evidence_ids"])),
                    (*spec["evidence_ids"], eid))
    parent_edges = rows("""SELECT parent_id,child_id FROM parent_child
                           WHERE parent_id IN (%s) AND child_id IN (%s)"""
                        % (",".join("?" * len(spec["member_ids"])), ",".join("?" * len(spec["member_ids"]))),
                        (*spec["member_ids"], *spec["member_ids"]))
    positions = spec["positions"]
    nodes, edges, node_by_id = [], [], {}
    def add_node(node_id, label, kind, extra=None):
        if node_id in node_by_id:
            if extra:
                node_by_id[node_id].update(extra)
            return
        x, y = positions.get(node_id, [800, 350])
        node = dict(id=node_id, label=label, type=kind, x=x, y=y, **(extra or {}))
        node_by_id[node_id] = node
        nodes.append(node)
    def add_edge(source, target, label, kind):
        edges.append(dict(id=f"edge-{len(edges)}", source=source, target=target, label=label, kind=kind))
    add_node("event", e["name"], "event")
    for fam in families:
        add_node(f"family-{fam['family_id']}", fam["label"], "family", {"family_id": fam["family_id"]})
    for m in members:
        add_node(f"person-{m['person_id']}", m["name"], "person",
                 {"person_id": m["person_id"], "family_id": m["family_id"]})
    for p in event_participants:
        add_node(f"person-{p['person_id']}", p["name"], "person",
                 {"person_id": p["person_id"], "family_id": p.get("family_id"), "role": p["role"]})
    for p in postings:
        add_node(f"posting-{p['id']}", f"{p['office']}\n{p['start_year'] or '年份未详'}", "posting")
    for ev in evidence:
        add_node(f"evidence-{ev['evidence_id']}", (ev["source_title"] or "").replace("cnkgraph", "").strip(),
                 "evidence", {"evidence_id": ev["evidence_id"]})
    for m in members:
        if m["family_id"] in family_ids:
            add_edge(f"family-{m['family_id']}", f"person-{m['person_id']}", "MEMBER_OF", "member")
    for edge in parent_edges:
        add_edge(f"person-{edge['parent_id']}", f"person-{edge['child_id']}", "PARENT_OF", "parent")
    for p in postings:
        add_edge(f"person-{spec['posting_person_id']}", f"posting-{p['id']}", "POSTED_AS", "posting")
    for p in event_participants:
        add_edge(f"person-{p['person_id']}", "event", p["role"], "part")
    for fam in families:
        add_edge(f"family-{fam['family_id']}", "event", f"DIRECT {fam['score']:.2f}", "family-event")
    for ev in evidence:
        add_edge(f"evidence-{ev['evidence_id']}", "event", "EVIDENCE_FOR", "evidence")
    network_count = one("SELECT COUNT(*) AS n FROM family_event WHERE event_id=? AND level='网络关联'", (eid,))["n"]
    return dict(event_id=eid, event_name=e["name"], available=True, mode="direct",
                focus="乌台诗案：弹劾、营救与连坐",
                message="以事件为中心：直接参与者、直接家族、关键任职与文本证据；节点可拖动。",
                nodes=nodes, edges=edges,
                counts={"participants": len(event_participants), "direct_families": len(families),
                        "network_families": network_count, "postings": len(postings),
                        "evidence": len(evidence), "nodes": len(nodes), "edges": len(edges)})

@api.get("/events/{eid}/graph")
def event_graph_detail(eid: str):
    return event_graph(eid)

@api.get("/events/{eid}")
def event_detail(eid: str):
    e = event_record(eid)
    linked = rows("""SELECT fe.*,f.label,f.dynasty,q.tier FROM family_event fe JOIN family f USING(family_id)
                  JOIN family_quality q USING(family_id) WHERE event_id=? ORDER BY score DESC,fe.family_id""",(eid,))
    groups = {key:[r for r in linked if r["level"] == value] for key,value in LEVELS.items()}
    return dict(event=e, participants=participants(eid), evidence_candidates=evidence_candidates(eid), families=groups,
                temporal_candidates=temporal_candidates(eid),
                evidence=rows("SELECT * FROM text_evidence WHERE event_id=? ORDER BY evidence_id",(eid,)),
                sources=[r["source"] for r in rows("SELECT source FROM event_source WHERE event_id=? ORDER BY source",(eid,))],
                counts={key+"_families":len(value) for key,value in groups.items()},
                graph=event_graph(eid), warnings=[EVENT_WARNING])

@api.get("/suggest")
def suggest(kind: Literal["families","persons","events"], limit: int = Query(8, ge=1, le=20)):
    """Small curated entry set so empty pickers are still discoverable."""
    if kind == "families":
        items = rows(FAMILY + " WHERE q.tier='core' ORDER BY q.core_rank, f.family_id LIMIT ?", (limit,))
    elif kind == "events":
        items = rows(EVENT_LIST + " ORDER BY participant_count DESC, family_count DESC, e.start_year, e.event_id LIMIT ?", (limit,))
    else:
        items = rows("""SELECT m.person_id,m.name,m.family_id,f.label AS family_label,f.dynasty
                        FROM family_member m JOIN family f USING(family_id)
                        WHERE m.is_official=1 AND m.person_id IN (SELECT person_id FROM event_participant)
                        GROUP BY m.person_id,m.name,m.family_id,f.label,f.dynasty
                        ORDER BY (SELECT COUNT(*) FROM event_participant p WHERE p.person_id=m.person_id) DESC,
                                 m.person_id LIMIT ?""", (limit,))
    return dict(families=items if kind == "families" else [],
                persons=items if kind == "persons" else [],
                events=items if kind == "events" else [], offices=[])

@api.get("/search")
def search(q: str = Query("",max_length=100)):
    if not q.strip():
        return dict(families=[],persons=[],events=[],offices=[])
    s,t = CC.convert(q.strip()),TC.convert(q.strip())
    family_hits = families(q=s,page_size=10)["items"]
    alias = PERSON_ALIASES.get(s)
    people = rows("""SELECT m.person_id,m.name,m.family_id,f.label AS family_label,f.dynasty
      FROM family_member m JOIN family f USING(family_id)
      WHERE m.name LIKE ? ESCAPE '!' OR m.name LIKE ? ESCAPE '!' OR m.person_id=?
      ORDER BY (m.name IN (?,?) OR m.person_id=?) DESC,m.is_official DESC,m.person_id,m.family_id LIMIT 10""",
                  (like(s),like(t),alias,s,t,alias or -1))
    event_hits = events(q=s,page_size=10)["items"]
    offices = rows("""SELECT office,COUNT(*) AS count FROM posting WHERE office LIKE ? ESCAPE '!' OR office LIKE ? ESCAPE '!'
                       GROUP BY office ORDER BY count DESC,office LIMIT 10""",(like(s),like(t)))
    return dict(families=family_hits,persons=people,events=event_hits,offices=offices)

@api.get("/evidence/{eid}")
def evidence_detail(eid: int):
    return required(one("SELECT * FROM v_family_text_evidence WHERE evidence_id=?", (eid,)), "evidence")

@api.get("/quality/overview")
def quality_overview():
    evidence = rows("SELECT quote_type,COUNT(*) AS count FROM text_evidence GROUP BY quote_type")
    expansion = [item for item in rows("SELECT f.family_id,f.label,q.tier,q.n_curated FROM family f JOIN family_quality q USING(family_id) ORDER BY f.label")
                 if item["family_id"] in expansion_ids()]
    statuses = rows("SELECT family_id,review_status,COUNT(*) AS count FROM expansion_event_review GROUP BY family_id,review_status")
    by_family = {}
    for row in statuses:
        by_family.setdefault(row["family_id"],{})[row["review_status"]] = row["count"]
    for row in expansion:
        row["event_coverage"] = by_family.get(row["family_id"],{})
    return dict(tiers=rows("SELECT tier,COUNT(*) AS count FROM family_quality GROUP BY tier"),
                evidence=evidence, evidence_quality=one("SELECT SUM(n_curated) AS curated,SUM(n_chronology) AS chronology,SUM(n_generic) AS generic FROM family_quality"),
                events=rows("SELECT level,COUNT(*) AS count FROM family_event GROUP BY level"),
                domains=rows("SELECT domain,n_events AS count FROM v_event_domain ORDER BY n_events DESC"),
                expansion=expansion,
                expansion_reviews=rows("SELECT review_status,COUNT(*) AS count FROM expansion_event_review GROUP BY review_status"),
                warnings=[EVENT_WARNING,"年谱条目可含多年或多句，证据条数按数据库条目计。",
                          f"扩族名单含 {len(expansion)} 家，其中 {len(by_family)} 家有事件复核行。"])

@api.get("/quality/families")
def quality_families(tier: Tier | None = None, min_generic: int | None = Query(None,ge=0),
                     max_curated: int | None = Query(None,ge=0), has_direct: bool | None = None,
                     page: Page = 1,page_size: Size = 20):
    sql,args = filters("SELECT * FROM v_family_quality",[("tier=?",tier),("n_generic>=?",min_generic),
        ("n_curated<=?",max_curated),("(n_direct_events>0)=?",has_direct)])
    return paged(sql+" ORDER BY quality_score, family_id",args,page,page_size)

@api.get("/quality/events")
def quality_events(page: Page = 1,page_size: Size = 20):
    result = paged(EVENT_LIST + " WHERE NOT EXISTS(SELECT 1 FROM event_participant p WHERE p.event_id=e.event_id) ORDER BY e.start_year,e.event_id",(),page,page_size)
    result.update(levels=rows("SELECT level,COUNT(*) AS count FROM family_event GROUP BY level"),warnings=[EVENT_WARNING])
    return result

@api.get("/consort")
def consort():
    items = rows(FAMILY + """ WHERE q.tier='core' AND (f.consort_group=1 OR f.dynasty='唐')
                          ORDER BY f.consort_group DESC,q.core_rank""")
    flags = {r["family_id"]:r["consort_group"] for r in rows("SELECT family_id,consort_group FROM family")}
    concentration = {}
    for row in rows("""SELECT p.family_id,p.person_id,COUNT(*) AS n FROM posting p JOIN family_quality q USING(family_id)
          JOIN family f USING(family_id) WHERE p.substantive=1 AND p.central=1 AND q.tier='core'
          AND (f.consort_group=1 OR f.dynasty='唐') GROUP BY p.family_id,p.person_id ORDER BY n DESC"""):
        concentration.setdefault(row["family_id"],[]).append(row["n"])
    for item in items:
        counts = concentration.get(item["family_id"], [])
        total = sum(counts)
        item.update(consort=bool(flags[item["family_id"]]),central_postings=total,
                    top1_share=counts[0]/total if total else None,top3_share=sum(counts[:3])/total if total else None,
                    hhi=sum((n/total)**2 for n in counts) if total else None)
        if item["yin_status"] in (None,"missing"):
            item["yin_share"] = None
    non = sorted([x for x in items if not x["consort"]],key=lambda x:x["n_officials"],reverse=True)
    def summary(group):
        out = {}
        for field in ("central_share","yin_share","kin_recommend","co_tenure_max","n_direct_events","top1_share","top3_share","hhi"):
            data = [(x[field],x["n_officials"]) for x in group if x[field] is not None]
            weight = sum(w for _,w in data)
            out[field] = dict(n=len(data),mean=mean(v for v,_ in data) if data else None,
                              weighted=sum(v*w for v,w in data)/weight if weight else None)
        return dict(n=len(group),metrics=out)
    return dict(items=items,summary=dict(consort=summary([x for x in items if x["consort"]]),
                 tang_non_consort=summary(non),exclude_largest=summary(non[1:]),exclude_top3=summary(non[3:])),
                warnings=[SAMPLE_WARNING,"加权以有实质任职人数为权重，缺失值排除。"])
