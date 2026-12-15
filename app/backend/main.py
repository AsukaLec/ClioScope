import csv
import base64
import hmac
import io
import json
import logging
import os
import time
import zipfile
from collections import defaultdict, deque

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from jsonschema import ValidationError

from . import narrative, research
from .db import ROOT, rows

app = FastAPI(title="史镜",version="2026-11-28")
app.add_middleware(CORSMiddleware,allow_origins=[
    x.strip() for x in os.environ.get("CORS_ORIGINS","http://localhost:5173,http://127.0.0.1:5173").split(",")
],allow_methods=["GET","POST"],allow_headers=["Content-Type"])

def error(status,message):
    codes = {400:"BAD_REQUEST",404:"NOT_FOUND",429:"RATE_LIMITED",502:"AI_INVALID_OUTPUT",503:"AI_UNAVAILABLE"}
    return JSONResponse(status_code=status,content={"error":{"code":codes.get(status,"INTERNAL"),
                                                           "message":message,"details":None}})

# Optional HTTP Basic gate for group-only deployments. Render health checks
# and CORS preflight are exempt. The gate is controlled by an explicit switch
# so credentials can stay in the environment while the site is briefly public.
AUTH_ENABLED = os.environ.get("APP_BASIC_AUTH_ENABLED", "0").strip().lower() in {"1", "true", "yes", "on"}
AUTH_USER = os.environ.get("APP_BASIC_AUTH_USER", "").strip()
AUTH_PASS = os.environ.get("APP_BASIC_AUTH_PASS", "").strip()

@app.middleware("http")
async def basic_gate(request: Request, call_next):
    if not AUTH_ENABLED or not AUTH_USER or not AUTH_PASS:
        return await call_next(request)
    if request.method == "OPTIONS" or request.url.path == "/api/health":
        return await call_next(request)
    header = request.headers.get("authorization", "")
    if not header.startswith("Basic "):
        return Response(status_code=401, headers={"WWW-Authenticate": 'Basic realm="ClioScope"'})
    try:
        user, password = base64.b64decode(header[6:]).decode("utf-8").split(":", 1)
    except Exception:
        return Response(status_code=401, headers={"WWW-Authenticate": 'Basic realm="ClioScope"'})
    if not (hmac.compare_digest(user, AUTH_USER) and hmac.compare_digest(password, AUTH_PASS)):
        return Response(status_code=401, headers={"WWW-Authenticate": 'Basic realm="ClioScope"'})
    return await call_next(request)

# In-memory per-IP limit for the endpoints that can consume the DeepSeek key.
# Render runs one process for this demo; this is a guard, not a distributed limiter.
AI_LIMIT = max(0, int(os.environ.get("AI_RATE_LIMIT_PER_HOUR", "60") or "0"))
AI_HITS = defaultdict(deque)

def client_ip(request):
    forwarded = request.headers.get("x-forwarded-for", "")
    return forwarded.split(",")[0].strip() if forwarded else (request.client.host if request.client else "unknown")

@app.middleware("http")
async def limit_ai(request: Request, call_next):
    path = request.url.path
    is_ai = request.method == "POST" and (path in {"/api/text/parse", "/api/text/link"} or path.startswith("/api/narrative/"))
    if is_ai and AI_LIMIT:
        now = time.time()
        hits = AI_HITS[client_ip(request)]
        while hits and now - hits[0] > 3600:
            hits.popleft()
        if len(hits) >= AI_LIMIT:
            return error(429, "AI 调用频率过高，请稍后再试。")
        hits.append(now)
    return await call_next(request)

@app.exception_handler(HTTPException)
async def http_error(request,exc):
    return error(exc.status_code,exc.detail)

@app.exception_handler(RequestValidationError)
async def invalid(request,exc):
    locations = [".".join(str(part) for part in item["loc"]) for item in exc.errors()]
    return error(400,"请检查参数："+", ".join(dict.fromkeys(locations)))

@app.exception_handler(Exception)
async def unexpected(request,exc):
    logging.getLogger(__name__).error("API request failed",exc_info=exc)
    return error(500,"服务暂时无法处理请求")

app.include_router(research.api,prefix="/api")
app.include_router(narrative.api,prefix="/api")

def download(body,filename,media_type):
    return Response(body,media_type=media_type,headers={"Content-Disposition":f'attachment; filename="{filename}"'})

def bundle(fid):
    detail = research.family_detail(fid)
    for name,table in (("members","family_member"),("postings","posting"),("events","family_event"),
                       ("evidence","text_evidence"),("branches","subfamily")):
        detail[name] = rows(f"SELECT * FROM {table} WHERE family_id=?",(fid,))
    return detail

@app.get("/api/export/family/{fid}.json")
def family_json(fid: str):
    return download(json.dumps(bundle(fid),ensure_ascii=False,indent=2),"family.json","application/json")

@app.get("/api/export/family/{fid}.csv")
def family_csv(fid: str):
    detail = bundle(fid)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer,"w",compression=zipfile.ZIP_DEFLATED) as archive:
        for name in ("members","postings","events","evidence"):
            records = detail[name]
            stream = io.StringIO()
            if records:
                writer = csv.DictWriter(stream,fieldnames=list(records[0]))
                writer.writeheader()
                writer.writerows(records)
            archive.writestr(name+".csv",stream.getvalue().encode("utf-8-sig"))
    return download(buffer.getvalue(),"family-csv.zip","application/zip")

@app.post("/api/export/story")
def export_story(body: dict, format: str = "md"):
    try:
        narrative.VALIDATE.validate(body)
    except ValidationError as exc:
        raise HTTPException(400,"内容未通过叙事协议校验") from exc
    claims = body["claims"]
    ids = {eid for item in [*claims,*body["cast"]] for eid in item["evidence_ids"]}
    evidence = {}
    for eid in ids:
        if not eid.isascii() or not eid.isdecimal() or len(eid)>18:
            raise HTTPException(400,"引用编号无效")
        evidence[eid] = research.evidence_detail(int(eid))
    if body["mode"]=="fiction" and ids:
        raise HTTPException(400,"架空叙事不含史料引用")
    for claim in claims:
        label,refs,confidence = claim["type"],claim["evidence_ids"],claim["confidence"]
        if (label=="fact" and not refs or label=="inference" and confidence is None
            or label=="fiction" and (refs or confidence is not None)
            or body["mode"]=="fiction" and label!="fiction"):
            raise HTTPException(400,"证据或标签与叙事模式不一致")
        if label=="fact" and not any(claim == narrative.fact(evidence[eid]) for eid in refs):
            raise HTTPException(400,"有据段落必须与引用记录一致")
    body = narrative.assemble(body["mode"],body["title"],body["cast"],claims,body["warnings"])
    if format=="json":
        return download(json.dumps(body,ensure_ascii=False,indent=2),"story.json","application/json")
    if format!="md":
        raise HTTPException(400,"导出格式须为 md 或 json")
    content = [f"# {body['title']}","",f"模式 · {body['mode']}",""]
    for claim in claims:
        citation = " [" + ", ".join("E"+x for x in claim["evidence_ids"]) + "]" if claim["evidence_ids"] else ""
        content.extend([f"**{narrative.LABELS[claim['type']]}** {claim['text']}{citation}",""])
    if ids:
        content.extend(["## 引用",""])
        for eid in sorted(ids,key=int):
            row = evidence[eid]
            content.append(f"- E{eid} · {row['source_title']} · {row['chapter'] or '章节未录'} · {row['quote_type']}")
    if body["warnings"]:
        content.extend(["","## 说明","",*(f"- {warning}" for warning in body["warnings"])])
    return download("\n".join(content),"story.md","text/markdown")

@app.api_route("/api/{path:path}",methods=["GET","POST"],include_in_schema=False)
def unknown(path: str):
    raise HTTPException(404,"接口不存在")

DIST = ROOT / "frontend" / "dist"
if (DIST / "index.html").is_file():
    app.mount("/assets",StaticFiles(directory=DIST / "assets"),name="assets")

    @app.get("/{path:path}",include_in_schema=False)
    def frontend(path: str):
        return FileResponse(DIST / "index.html")
