import os
import sqlite3
from contextlib import closing
from pathlib import Path

from dotenv import load_dotenv
from fastapi import HTTPException, Query
from opencc import OpenCC
from typing import Annotated

ROOT = Path(__file__).resolve().parents[1]
HANDOFF = ROOT.parent / "handoff"
load_dotenv(ROOT / ".env")
DB = Path(os.environ.get("DATABASE_PATH", ROOT / "data" / "research_db.sqlite")).resolve()
CC = OpenCC("t2s")
TC = OpenCC("s2t")
Page = Annotated[int, Query(ge=1, le=1000000)]
Size = Annotated[int, Query(ge=1, le=100)]
LEVELS = {"direct": "直接参与", "network": "网络关联", "temporal": "时间重叠"}
EVENT_WARNING = "时间重叠只表示任职窗口与事件窗口相交，不能据此判断参与。"
SAMPLE_WARNING = "外戚样本仅 3 家，结果仅供描述，不支持因果或显著性推断。"
PERSON_ALIASES = {"苏东坡": 3767, "东坡": 3767, "子瞻": 3767, "子由": 1493, "老泉": 3762}

def connect():
    conn = sqlite3.connect(DB.as_uri() + "?mode=ro&immutable=1", uri=True)
    conn.row_factory = sqlite3.Row
    return closing(conn)

def rows(sql, values=()):
    with connect() as conn:
        return [dict(row) for row in conn.execute(sql, values)]

def one(sql, values=()):
    result = rows(sql, values)
    return result[0] if result else None

def required(record, kind):
    if record is None:
        raise HTTPException(404, f"{kind} not found")
    return record

def paged(sql, values, page, page_size):
    with connect() as conn:
        total = conn.execute("SELECT COUNT(*) FROM (" + sql + ")", values).fetchone()[0]
        cursor = conn.execute(sql + " LIMIT ? OFFSET ?", (*values, page_size, (page - 1) * page_size))
        return dict(items=[dict(row) for row in cursor], total=total, page=page, page_size=page_size)

def filters(base, conditions):
    clauses, values = [], []
    for clause, value in conditions:
        if value is not None:
            clauses.append(clause)
            values.append(value)
    return base + (" WHERE " + " AND ".join(clauses) if clauses else ""), values

def like(value):
    return "%" + value.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%"

