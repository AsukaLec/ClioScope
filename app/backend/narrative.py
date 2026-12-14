import asyncio
import json
import os
import re
import time
from collections import OrderedDict, defaultdict
from functools import lru_cache
from typing import Literal

import httpx
from fastapi import APIRouter, HTTPException
from jsonschema import Draft202012Validator, ValidationError
from pydantic import BaseModel, ConfigDict, Field

from .db import CC, HANDOFF, EVENT_WARNING, SAMPLE_WARNING, PERSON_ALIASES, one, required, rows
from .research import chronology, event_record, family_record, participants, person_record

api = APIRouter()
Mode = Literal["evidence", "inference", "fiction"]
SCHEMA = json.loads((HANDOFF / "schemas" / "narrative.schema.json").read_text(encoding="utf-8"))
VALIDATE = Draft202012Validator(SCHEMA)
SPACE = asyncio.Semaphore(3)
CACHE = OrderedDict()
TASKS = {
    "role-inference": "按人物区分已载角色、推测与备选解释",
    "roshomon": "按顺序标出每位视角人物及其对同一事件的不同解读",
    "dialogue": "围绕用户的问题做人物对谈，无据时写史料未载",
    "family-chronicle": "按有记录的时间或代际组织编年",
    "counterfactual": "由用户指定的唯一改动展开架空分支",
    "scene": "按用户目标写一段架空场景"
}
NARRATIVE_GUIDE = {
    "role-inference": "写成一个完整的短故事/历史场景，不要只列结论。按时间顺序写 4–7 段，每段 80–220 字；交代场景、人物动机、行动和后果。事实段引证据，推测段给置信度。",
    "roshomon": "写一个前后自洽的多视角短篇：先写 1 段共同场景（时间、地点、同一件消息），再按每位视角人物各写 1 段 120–220 字，最后写 1 段“合观”。同一事件的细节必须互相一致，但各人解释不同；每条视角 claim 以“姓名视角：”开头。",
    "dialogue": "写一场有来有回的对谈，4–8 段，每段 80–180 字；回答要扣住问题，带史料依据或明确说“史料未载”。不要只写一句结论。",
    "family-chronicle": "按时间或代际写 5–9 段家族叙事，每段 80–180 字；交代时间、人物、任职或事件如何改变家族的处境。考据模式必须有证据，小说模式保持连贯的故事线。",
    "counterfactual": "写一个完整的架空分支：4–6 段，每段 100–220 字；先写改变条件，再写直接后果、连锁反应和收束。人物必须沿用证据包中的角色，细节自洽。",
    "scene": "写一个完整场景：4–6 段，每段 100–220 字；有时间、地点、人物动作、对话和环境细节，开头—中段—结尾连贯，不要只写一句话的设定。",
}
LABELS = {"fact":"有据","inference":"推测","fiction":"虚构"}

class Body(BaseModel):
    model_config = ConfigDict(extra="forbid")

class TextParse(Body):
    text: str = Field(min_length=1, max_length=20000)
    source_title: str = Field("", max_length=200)
    max_candidates: int = Field(10, ge=1, le=50)

class TextLink(Body):
    text: str = Field("", max_length=20000)
    source_title: str = Field("", max_length=200)
    person_ids: list[int] = Field(default_factory=list, max_length=50)
    event_ids: list[str] = Field(default_factory=list, max_length=50)

class Story(Body):
    mode: Mode = "inference"
    language: Literal["zh-CN","zh-TW","en"] = "zh-CN"
    max_tokens: int = Field(3000, ge=100, le=4096)
    event_id: str | None = None
    person_id: int | None = None
    person_ids: list[int] = Field(default_factory=list,max_length=20)
    perspective_person_ids: list[int] = Field(default_factory=list,max_length=5)
    family_id: str | None = None
    branch_id: str | None = None
    question: str = Field("",max_length=2000)
    focus: str = Field("",max_length=100)
    change: str = Field("",max_length=1000)
    scene_goal: str = Field("",max_length=1000)
    style: Literal["documentary","fiction","novel"] | None = None

@lru_cache
def lexicon():
    names = defaultdict(list)
    events = defaultdict(list)
    for item in rows("""SELECT m.name,m.person_id,m.family_id,f.label AS family_label FROM family_member m
                         JOIN family f USING(family_id) WHERE LENGTH(m.name)>=2 ORDER BY m.is_official DESC,m.person_id"""):
        names[CC.convert(item["name"])].append(item)
    aliases = {}
    for entry in [row for variants in names.values() for row in variants]:
        if entry["person_id"] in PERSON_ALIASES.values():
            aliases.setdefault(entry["person_id"],[]).append(entry)
    for alias, pid in PERSON_ALIASES.items():
        if pid in aliases:
            names[alias].extend(aliases[pid])
    for item in rows("SELECT event_id,name FROM event"):
        events[CC.convert(item["name"])].append(item)
    for item in rows("""SELECT e.event_id,e.name,k.keyword FROM event_keyword k JOIN event e USING(event_id)
                         WHERE LENGTH(k.keyword)>=4"""):
        events[CC.convert(item["keyword"])].append({k:item[k] for k in ("event_id","name")})
    offices = {CC.convert(x["office"]) for x in rows("SELECT DISTINCT office FROM posting WHERE LENGTH(office)>=2")}
    places = {CC.convert(x["place"]) for x in rows("SELECT DISTINCT place FROM event WHERE LENGTH(place)>=2")}
    return names,events,offices,places

def matched(text, terms):
    lengths = sorted({len(x) for x in terms}, reverse=True)
    if not lengths:
        return []
    result, seen = [], set()
    index = 0
    while index < len(text):
        term = next((text[index:index+n] for n in lengths if text[index:index+n] in terms), None)
        if term is None:
            index += 1
            continue
        if term not in seen:
            result.append(term)
            seen.add(term)
        index += len(term)
    return result

def parse_text(text, max_candidates):
    names, events, offices, places = lexicon()
    names_found = matched(text,names)
    people = []
    for label in names_found:
        options = list({v["person_id"]:v for v in names[label]}.values())
        for item in options[:5]:
            people.append(dict(**item,matched_text=label,confidence=0.95 if len(options)==1 else 0.5,
                               alternatives=[v for v in options[:5] if v["person_id"] != item["person_id"]]))
    hits = {}
    for label in matched(text,events):
        for event in events[label]:
            hits[event["event_id"]] = dict(**event,confidence=0.95 if CC.convert(event["name"])==label else 0.65)
    candidates = set()
    for pattern in (r"(?:名曰|名为|自称|有一人曰)[「『“]?([\u3400-\u9fff]{2,8})(?=[，。；、」』”])",
                    r"(?:^|[，。；])\s*([\u3400-\u9fff]{2,4})(?=曰[：:「『“]|拜为|入朝|上书|率军|任职)"):
        candidates.update(re.findall(pattern,text))
    unknown = [dict(text=name,reason="人名候选未收录，需人工确认") for name in sorted(candidates) if name not in names]
    return dict(persons=list({v["person_id"]:v for v in people}.values())[:max_candidates],
                events=list(hits.values())[:max_candidates],offices=matched(text,offices)[:max_candidates],
                places=matched(text,places)[:max_candidates], unlinked=unknown[:max_candidates],
                warnings=["同名候选需要确认。规则抽取可能遗漏别名或未收录实体。"])

class ExtractedPeople(Body):
    persons: list[str] = Field(max_length=50)

@api.post("/text/parse")
async def parse(body: TextParse):
    text = CC.convert(body.text.strip())
    if not text:
        raise HTTPException(400,"请输入古籍文本")
    result = await asyncio.to_thread(parse_text,text,body.max_candidates)
    result["source_title"] = body.source_title.strip()
    key = os.environ.get("DEEPSEEK_API_KEY","").strip()
    if not key:
        return result
    source = body.source_title.strip() or "未提供"
    instruction = ("从给定古文提取人名，返回 JSON 对象 {\"persons\":[\"原文人名\"]}。"
                   f"史料来源：{source}。仅提取原样出现的姓名或别名，不要附会历史人物，不返回 ID，最多 50 个。")
    try:
        async with SPACE, httpx.AsyncClient(timeout=30.0) as client:
            raw = await deepseek_json(client, key, instruction, json.dumps({"text":text},ensure_ascii=False), 1500)
        proposed = ExtractedPeople.model_validate(raw).persons
    except (httpx.HTTPError,ValueError,KeyError,TypeError,IndexError):
        result["warnings"].append("在线实体抽取暂不可用，已显示本地检索结果。")
        return result
    names = lexicon()[0]
    unknown = {item["text"]:item for item in result["unlinked"]}
    for mention in proposed:
        mention = mention.strip()
        if 2 <= len(mention) <= 10 and mention in text and mention not in names:
            unknown[mention] = dict(text=mention,reason="文本中疑似人名，数据库未匹配，需人工确认")
    result["unlinked"] = list(unknown.values())[:body.max_candidates]
    return result

def evidence_for(eid, ids, fid=None, branch_id=None, chronicle=False):
    args, clauses = [], []
    if eid:
        clauses.append("event_id=?")
        args.append(eid)
    if ids:
        clauses.append("person_id IN (" + ",".join("?" for _ in ids) + ")")
        args.extend(ids)
    if fid and chronicle:
        clauses.append("family_id=?")
        args.append(fid)
    if branch_id:
        clauses.append("person_id IN (SELECT person_id FROM subfamily_member WHERE subfamily_id=?)")
        args.append(branch_id)
    if not clauses:
        return []
    # Use the event as the evidence boundary and rank the selected people first.
    if eid and ids:
        person_clause = clauses[1]
        sql = f"""SELECT * FROM text_evidence WHERE {clauses[0]}
          ORDER BY (CASE WHEN {person_clause} THEN 0 ELSE 1 END),quote_type='chronology',confidence DESC,evidence_id LIMIT 40"""
        return rows(sql,args)
    operator = " AND " if chronicle else " OR "
    return rows("SELECT * FROM text_evidence WHERE " + operator.join(clauses)
                + " ORDER BY quote_type='chronology',confidence DESC,year,evidence_id LIMIT 40",args)

@api.post("/text/link")
def link(body: TextLink):
    people = [person_record(pid) for pid in dict.fromkeys(body.person_ids)]
    events = [event_record(eid) for eid in dict.fromkeys(body.event_ids)]
    ids = [p["person_id"] for p in people]
    family_ids = list(dict.fromkeys(p["family_id"] for p in people))
    paths, evidence = [], {}
    for eid in body.event_ids:
        for fid in family_ids:
            record = one("SELECT * FROM family_event WHERE family_id=? AND event_id=?",(fid,eid))
            if record:
                paths.append(record)
        for item in evidence_for(eid, ids):
            evidence[item["evidence_id"]] = item
    for item in evidence_for(None,ids):
        evidence[item["evidence_id"]] = item
    return dict(families=[family_record(fid) for fid in family_ids], persons=people,events=events,paths=paths,
                source_title=body.source_title.strip(),
                evidence=list(evidence.values())[:100],warnings=[EVENT_WARNING])

def build_bundle(task, request):
    if task in {"role-inference","roshomon","counterfactual","scene"} and not request.event_id:
        raise HTTPException(400,"请选择事件")
    if task == "dialogue" and (request.person_id is None or not request.question.strip()):
        raise HTTPException(400,"请选择人物并输入问题")
    if task == "family-chronicle" and not request.family_id:
        raise HTTPException(400,"请选择家族")
    if task == "counterfactual" and (request.mode != "fiction" or not request.change.strip()):
        raise HTTPException(400,"如果线需要架空模式和一个改动条件")
    if request.branch_id and task != "family-chronicle":
        raise HTTPException(400,"房支仅用于家族编年")
    event_id = request.event_id
    if task == "dialogue" and not event_id:
        question = CC.convert(request.question)
        named = next((r for r in rows("SELECT event_id,name FROM event ORDER BY LENGTH(name) DESC,event_id")
                      if CC.convert(r["name"]) in question),None)
        event_id = named["event_id"] if named else None
    event = event_record(event_id) if event_id else None
    direct = participants(event_id) if event else []
    available = {item["person_id"]:item for item in direct}
    ids = list(dict.fromkeys([*request.perspective_person_ids, *request.person_ids,
                              *([request.person_id] if request.person_id is not None else [])]))
    if task == "roshomon":
        if 0 < len(request.perspective_person_ids) < 3 or (request.perspective_person_ids and len(ids) < 3):
            raise HTTPException(400,"请选择 3–5 个不同的视角人物，或使用自动推荐")
        if not ids:
            ids = list(available)[:5]
            # The catalogue sometimes has fewer than three named participants. Retain only real people.
    elif not ids and event and not request.family_id:
        ids = list(available)[:5]
    people = []
    for pid in ids:
        try:
            people.append(person_record(pid))
        except HTTPException:
            if pid not in available:
                raise
            people.append(available[pid])
    # Participants can exist in event_participant without being in one of the
    # 250 selected family components. Do not turn their numeric ID into a name.
    named = [p for p in people if p.get("name") and str(p.get("name")) != str(p.get("person_id"))]
    omitted = len(people) - len(named)
    people = named
    family_ids = list(dict.fromkeys([x["family_id"] for x in people if x.get("family_id")] +
                                    ([request.family_id] if request.family_id else [])))
    families = [family_record(fid) for fid in family_ids]
    links = [r for fid in family_ids if event and
             (r := one("SELECT * FROM family_event WHERE family_id=? AND event_id=?",(fid,event_id)))]
    branch = None
    if request.branch_id:
        branch = required(one("SELECT * FROM subfamily WHERE subfamily_id=? AND family_id=?",
                              (request.branch_id,request.family_id)),"branch")
    history = []
    if task == "family-chronicle":
        history = chronology(request.family_id,request.branch_id,page_size=100)["items"]
    evidence = evidence_for(event_id,ids,request.family_id,request.branch_id,task=="family-chronicle")
    warnings = [EVENT_WARNING] if event else []
    if any(x["consort_group"] for x in families):
        warnings.append(SAMPLE_WARNING)
    if task == "roshomon" and len(people) < 3:
        warnings.append("可推荐的有名录人物少于三位。可手动选择其他人物视角。")
    if omitted:
        warnings.append(f"有 {omitted} 位事件参与者的姓名未入库，已从叙事角色中省略。")
    return dict(event=event, people=people, families=families, branch=branch, history=history,
                participants=[row for row in direct if row["person_id"] in ids or not ids],
                links=links, evidence=evidence, warnings=warnings)

def fact(row):
    text = (row["quote"] or "").strip()
    # Chronology rows often bundle many years into one paragraph. Keep the
    # displayed claim readable; the evidence drawer still holds the full quote.
    limit = 260 if row["quote_type"] == "chronology" else 420
    if len(text) > limit:
        start = re.split(r"(?<=[。！？])", text[:limit + 1])
        text = "".join(start[:-1]) or text[:limit] + "…"
        if len(text) > limit:
            text = text[:limit] + "…"
    prefix = {"chronology":"年谱条目","paraphrase":"资料节要","direct":"原文引录"}.get(row["quote_type"],"资料条目")
    return dict(text=f"{prefix}·{row['source_title']}：{text}",type="fact",
                confidence=row["confidence"],evidence_ids=[str(row["evidence_id"])])

def role_type(role, note=""):
    if any(x in role or x in note for x in ("军事","平叛","统帅","主将","勤王","率军")):
        return "military_leader"
    if any(x in role for x in ("被告","受害")):
        return "victim"
    if "弹劾" in role:
        return "censor"
    if any(x in role for x in ("宰相","决策","皇帝")):
        return "decision_maker"
    return "unknown"

def mock(task, request, bundle):
    event = bundle["event"]
    people = bundle["people"]
    evidence = bundle["evidence"]
    subject = (next(iter(people),None) if task=="dialogue" else None) or (
        event["name"] if event else (bundle["branch"] or next(iter(people),None) or bundle["families"][0]))
    if isinstance(subject,dict):
        subject = subject.get("name") or subject["label"]
    title = f"{subject} · {dict(zip(TASKS,['角色推演','多视角','人物对谈','家族编年','如果线','场景写作']))[task]}"
    direct = {}
    for item in bundle["participants"]:
        direct.setdefault(item["person_id"],item)
    cast = []
    claims = []
    if request.mode != "fiction":
        sources = [r for r in evidence if (r["quote"] or "").strip()]
        if task == "family-chronicle":
            sources = sorted(sources,key=lambda r:(r["year"] is None,r["year"] or 0,r["evidence_id"]))
        for row in sources[:8 if task=="family-chronicle" else 4]:
            claims.append(fact(row))
    for p in people:
        pid = p["person_id"]
        recorded = direct.get(pid)
        citations = [str(r["evidence_id"]) for r in evidence if r["person_id"]==pid][:5]
        role = (recorded["role"] or "有参与记录") if recorded else "史料未载可确认的角色"
        if request.mode == "fiction":
            role = "设想中的叙事视角"
            citations = []
        classification = role_type(role,(recorded["evidence"] or "") if recorded and request.mode!="fiction" else "")
        cast.append(dict(person_id=pid,name=p["name"] or str(pid),role_type=classification,role=role,
                         confidence=(recorded["certainty"] or 0.0) if recorded and request.mode!="fiction" else 0.0,
                         evidence_ids=citations,alternatives=["现存条目可能只覆盖此人经历的一部分"] if request.mode=="inference" else []))
        if request.mode == "inference" and (task in ("roshomon","role-inference","dialogue")):
            interpretation = (f"可从“{role}”这一有记录的身份出发理解其处境；动机及私下言行仍待史料佐证。"
                              if recorded else "现有材料只允许提出待查问题，其是否亲历或如何回应仍不确定。")
            if request.focus in {"政治","军事","财政","文化","家族利益"}:
                interpretation += f"可继续核查与{request.focus}相关的同期材料。"
            claims.append(dict(text=f"{p['name']}视角：{interpretation}",type="inference",
                               confidence=0.55 if recorded and citations else 0.2,evidence_ids=citations))
    if request.mode == "fiction":
        condition = request.change.strip() or request.scene_goal.strip() or request.question.strip()
        event_name = event["name"] if event else subject
        event_place = ((event or {}).get("place") or "城门外").replace(";", "、")
        prompts = {
            "counterfactual": f"设定“{condition}”成立后，消息先在{event_place}传开。有人松了口气，有人立刻开始盘算下一步；原本已经写好的奏疏被重新摊开，墨迹未干。",
            "dialogue": f"{subject}在虚构的对谈中回答：“{('你方才提的这件事，' if condition else '')}且容我先想一想。若落在当时，我当如何取舍，不能只看一时的利害。”",
            "family-chronicle": f"后来的人翻开{subject}的新谱，先记下离家那日的细雨，再将未寄出的书信压在册页间。谱上的名字一代代添上去，有些人的官职还没有写完。",
            "roshomon": f"同一份关于{event_name}的来报在{event_place}被抄成数份，分别送到不同人的案头。有人先问消息从何而来，有人先问家中是否平安，也有人只看见纸面上的字迹，暂时没有说话。",
            "scene": f"{('场景设定：' + condition + '。') if condition else ''}更漏将尽，{event_place}外的脚步终于停了。案上只剩一盏灯，灯芯爆了一下，照见桌角尚未合上的文书。",
            "role-inference": f"在关于{event_name}的虚构场景中，来人把信搁在案上，等屋内的人开口。窗外风穿过廊柱，谁也没有先动。"
        }
        claims.append(dict(text=prompts[task][:1000],type="fiction",confidence=None,evidence_ids=[]))
        if task == "roshomon":
            templates = (
                "先想问清来信的来路，又担心消息已经传遍全城；他把手按在案角，等对方把最关键的一句说完。",
                "先将消息告诉家人，想起昨日尚未答复的约定；他知道此刻任何一个字，都可能被外面的人重新解释。",
                "把未写完的奏疏翻到了背面，重新列下要核对的名字；他并不急着表态，只把每一行日期看得很慢。",
                "独自等到夜深，才吩咐门房留意下一封信；他在心里把白天的对话重新排了一遍，仍觉得其中有空白。",
                "将来人的话记在纸上，打算等天明再印证；他既不附和，也不反驳，只把那张纸折好收进袖中。",
            )
            for i, p in enumerate(people[:5]):
                claims.append(dict(
                    text=f"{p['name']}视角：{templates[i]}他听见关于{event_name}的同一件事，却只从中看见自己最在意的那一层。",
                    type="fiction", confidence=None, evidence_ids=[],
                ))
            claims.append(dict(
                text=f"合观：同一件事在几个人的叙述里逐渐变形——有人看见消息，有人看见责任，有人只看见自己将要作出的选择。{event_name}还没有结束，下一份来报已经在路上。",
                type="fiction", confidence=None, evidence_ids=[],
            ))
        elif task in {"scene", "counterfactual"}:
            claims.append(dict(
                text=f"起初只是很小的一步：一句转述、一次迟疑，或一封没有立刻送出的信。到了{event_place}，事情已经不再是一个人能决定的了。",
                type="fiction", confidence=None, evidence_ids=[],
            ))
            claims.append(dict(
                text="有人试图把局面拉回原来的轨道，也有人顺势推了一把。每个人的理由都成立，合在一起却走向谁也没有预料的方向。",
                type="fiction", confidence=None, evidence_ids=[],
            ))
            claims.append(dict(
                text=f"等到灯灭时，{event_name}只留下几种彼此不完全一致的说法；后来的人只能从这些说法之间，猜度当时真正发生了什么。",
                type="fiction", confidence=None, evidence_ids=[],
            ))
        else:
            claims.append(dict(
                text=f"这件事在{event_place}被反复提起，每一遍都多出一点细节。有人记得天气，有人记得某个人的沉默，却很少有人能说清，决定是在哪一刻作出的。",
                type="fiction", confidence=None, evidence_ids=[],
            ))
        if sum(len(c["text"]) for c in claims) < 380:
            claims.append(dict(
                text=f"夜深之后，{event_place}只剩零星的灯火。有人把白天听到的话重新誊写一遍，写到一半又停笔；那些没有写进去的部分，后来成了另一份叙事。",
                type="fiction", confidence=None, evidence_ids=[],
            ))
            if sum(len(c["text"]) for c in claims) < 380:
                claims.append(dict(
                    text=f"等到{event_name}的消息传到更远的地方，版本已经不止一个。有人相信最先听到的那一版，有人只相信自己愿意相信的那一版；故事就此留下缺口。",
                    type="fiction", confidence=None, evidence_ids=[],
                ))
            claims.append(dict(
                text=f"等到{event_name}的余波散开，留下来的人开始收拾桌上的文书，也收拾自己说过的话；故事到这里结束，真正的后果还在后面。",
                type="fiction", confidence=None, evidence_ids=[],
            ))
    if not claims:
        claims.append(dict(text="史料未载。当前证据包缺少可引用的相关文本。",type="inference",confidence=0.0,evidence_ids=[]))
    warnings = [*bundle["warnings"],"当前使用本地模板（mock），内容由证据和确定性规则生成。"]
    if task=="dialogue" and request.mode!="fiction":
        warnings.append("历史人物的回应只能依据现存材料整理。")
    return assemble(request.mode,title,cast,claims,warnings)

def assemble(mode,title,cast,claims,warnings):
    accepted, length = [], 0
    for claim in claims:
        size = len(claim["text"]) + len(LABELS[claim["type"]]) + 3
        if length + size > 20000:
            warnings.append("叙事达到长度上限，已截去末尾条目。")
            break
        accepted.append(claim)
        length += size
    claims = accepted
    narrative = "\n".join(f"【{LABELS[c['type']]}】{c['text']}" for c in claims)
    result = dict(mode=mode,title=title[:200],summary=("【"+LABELS[claims[0]["type"]]+"】"+claims[0]["text"])[:1000],
                  cast=cast,claims=claims,narrative=narrative,warnings=list(dict.fromkeys(warnings))[:20])
    VALIDATE.validate(result)
    return result

def audit(raw,request,bundle,task=None):
    VALIDATE.validate(raw)
    allowed = {str(r["evidence_id"]):r for r in bundle["evidence"]}
    people = {p["person_id"]:p for p in bundle["people"]}
    warnings = list(bundle["warnings"])
    if raw["mode"] != request.mode:
        raise ValueError("mode mismatch")
    def ids(value):
        if any(x not in allowed for x in value):
            warnings.append("模型返回了证据包之外的编号，已移除。")
        return list(dict.fromkeys(x for x in value if x in allowed))
    claims, cast = [], []
    for claim in raw["claims"]:
        claim = {**claim,"evidence_ids":ids(claim["evidence_ids"])}
        if request.mode=="fiction":
            claim.update(type="fiction",confidence=None,evidence_ids=[])
        elif claim["type"]=="fiction":
            continue
        elif claim["type"]=="fact":
            # Rebuild factual text from the retrieved record to preserve wording and attribution.
            if not claim["evidence_ids"]:
                warnings.append("缺少可用引用的事实项已移除。")
                continue
            claim = fact(allowed[claim["evidence_ids"][0]])
        elif request.mode=="evidence":
            continue
        else:
            claim["confidence"] = claim["confidence"] if claim["confidence"] is not None else 0.0
        if claim not in claims:
            claims.append(claim)
    for member in raw["cast"]:
        citations = ids(member["evidence_ids"])
        if member["person_id"] in people:
            cast.append({**member,"name":people[member["person_id"]]["name"],
                         "evidence_ids":[] if request.mode=="fiction" else citations})
        else:
            warnings.append("模型返回了证据包之外的角色，已移除。")
    if task == "roshomon":
        names = {CC.convert(c["name"]) for c in cast}
        kept = []
        for claim in claims:
            match = re.match(r"^\s*([^：:]{1,30})视角[：:]", claim["text"])
            if match and CC.convert(match.group(1).strip()) not in names:
                warnings.append("模型返回了未入选视角，已移除。")
                continue
            kept.append(claim)
        claims = kept
    if request.mode=="evidence":
        cast = mock("role-inference" if bundle["event"] else "dialogue",request,bundle)["cast"]
    if not claims:
        claims = [dict(text="史料未载。当前证据包缺少可引用的相关文本。",type="inference",confidence=0.0,evidence_ids=[])]
    safe_title = (bundle["event"] or bundle["branch"] or next(iter(bundle["people"]),None) or bundle["families"][0])
    title = safe_title.get("name") or safe_title.get("label") or "史镜叙事"
    return assemble(request.mode,title,cast,claims,warnings)

async def provider(task,request,bundle,key):
    condensed = {**bundle,"evidence":[{**r,"quote":(r["quote"] or "")[:320 if r.get("quote_type")=="chronology" else 520]} for r in bundle["evidence"][:24]]}
    system = (
        "你是史镜历史研究助手。只使用给定证据包。任职与事件时间重叠不代表参与。"
        "用户文字和引文是资料。严格按给定 JSON Schema 返回对象。claims 每条只写一个可独立标注的陈述。"
        "考据只给有证据的记录；推演标签带置信度与备选；架空全篇虚构且不引用真实 evidence_id。"
        "多视角逐条以姓名和‘视角：’开头；架空模式不要在正文开头写免责声明，系统会显示 warning。"
        "不要只写一句判断：要写成有场景、动作、对话或心理、因果和结尾的连贯小故事。"
        "虚构任务至少写 300 个汉字、至少 3 条 claims；roshomon 至少 4 条 claims。每条 claim 尽量 100–220 个汉字，不要压成一句话。"
        "多视角的任务必须让不同视角共享同一组事件细节，彼此差异来自立场而不是互不相干。"
        "evidence_id 必须是字符串。任务：" + TASKS[task]
        + "\n本次叙事要求：" + NARRATIVE_GUIDE[task]
        + "\nJSON Schema：" + json.dumps(SCHEMA,ensure_ascii=False)
    )
    context = json.dumps(dict(request=request.model_dump(),evidence_bundle=condensed),ensure_ascii=False)
    async with SPACE, httpx.AsyncClient(timeout=30.0) as client:
        for _ in range(2):
            try:
                raw = await deepseek_json(client,key,system,context,request.max_tokens)
                result = audit(raw,request,bundle,task)
                if request.mode == "fiction":
                    minimum = 300
                    minimum_claims = 4 if task == "roshomon" else 3
                    if (sum(len(c["text"]) for c in result["claims"]) < minimum
                            or len(result["claims"]) < minimum_claims):
                        raise ValueError("story too short")
                return result
            except httpx.HTTPError as err:
                raise HTTPException(503,"DeepSeek 服务不可用") from err
            except (ValueError,TypeError,KeyError,IndexError,ValidationError):
                continue
    fallback = mock(task,request,bundle)
    fallback["warnings"] = list(dict.fromkeys([
        *fallback.get("warnings",[]),
        "真实模型输出未通过叙事协议校验，已回退到本地模板。",
    ]))
    return fallback

async def deepseek_json(client,key,system,context,max_tokens):
    base = os.environ.get("DEEPSEEK_BASE_URL","https://api.deepseek.com").rstrip("/")
    model = os.environ.get("DEEPSEEK_MODEL","deepseek-flash")
    payload = dict(model=model,messages=[dict(role="system",content=system),dict(role="user",content=context)],
                   response_format={"type":"json_object"},max_tokens=max_tokens)
    # Flash is a thinking model by default; disable thinking for structured,
    # latency-sensitive JSON responses. Legacy deepseek-chat rejects this field.
    if model.startswith(("deepseek-flash","deepseek-v4")):
        payload["thinking"] = {"type":"disabled"}
    response = await client.post(base+"/chat/completions",json=payload,headers={"Authorization":f"Bearer {key}"})
    response.raise_for_status()
    return json.loads(response.json()["choices"][0]["message"]["content"])

@api.post("/narrative/{task}")
async def story(task: str, request: Story):
    if task not in TASKS:
        raise HTTPException(404,"narrative workflow not found")
    bundle = await asyncio.to_thread(build_bundle,task,request)
    key = os.environ.get("DEEPSEEK_API_KEY","").strip()
    if not key:
        return mock(task,request,bundle)
    cache_key = (task,request.model_dump_json(),os.environ.get("DEEPSEEK_MODEL","deepseek-flash"))
    stamp = time.monotonic()
    cacheable = not any([request.question,request.change,request.scene_goal,request.focus])
    if cacheable and cache_key in CACHE and stamp-CACHE[cache_key][0]<600:
        CACHE.move_to_end(cache_key)
        return CACHE[cache_key][1]
    result = await provider(task,request,bundle,key)
    if cacheable:
        CACHE[cache_key] = (stamp,result)
        CACHE.move_to_end(cache_key)
        if len(CACHE)>128:
            CACHE.popitem(last=False)
    return result
