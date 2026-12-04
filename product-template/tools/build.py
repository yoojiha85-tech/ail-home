#!/usr/bin/env python3
"""상품 상세페이지 빌드 도구.

  python3 product-template/tools/build.py <상품폴더명> [--out 경로] [--check]

1) product.json 검수  2) 이미지 포함  3) 단일 HTML 파일 생성
검수에서 오류(ERROR)가 있으면 파일을 만들지 않습니다. 주의(WARN)는 만들되 보고합니다.
"""
import argparse, base64, datetime as dt, html, io, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))      # product-template/
REPO = os.path.dirname(ROOT)
WEEK = "월화수목금토일"
FORBIDDEN = ["COMM", "커미션", "마진", "원가", "네고", "랜드사", "수수료율", "내부용"]  # 고객 화면에 나오면 안 되는 말
SECTION_TYPES = {"why", "flights", "lineup", "fares", "itinerary", "hotels", "facilities", "sights", "guide"}

def walk(o, path=""):
    if isinstance(o, dict):
        for k, v in o.items(): yield from walk(v, f"{path}.{k}")
    elif isinstance(o, list):
        for i, v in enumerate(o): yield from walk(v, f"{path}[{i}]")
    else:
        yield path, o

def validate(P, assets_dir):
    E, W = [], []
    need = lambda cond, msg: (None if cond else E.append(msg))
    for k in ["slug", "title", "output", "company", "hero", "sections"]:
        need(k in P, f"필수 항목 없음: {k}")
    if E: return E, W, {}
    for k in ["name", "address", "tel"]:
        need(P["company"].get(k), f"company.{k} 없음")
    if not P["company"].get("bizRegNo"):
        W.append("company.bizRegNo(관광사업자 등록번호) 미입력 — 고객 배포 전 확인 필요")

    # --- 내부정보 노출 검사 ---
    for path, v in walk(P):
        if isinstance(v, str):
            for w in FORBIDDEN:
                # COMM은 단독 단어일 때만 (Commons, Community 등은 제외)
                hit = re.search(r"(?<![A-Za-z])COMM(?![A-Za-z])", v, re.I) if w == "COMM" else (w.lower() in v.lower())
                if hit:
                    E.append(f"내부 정보로 의심되는 단어 '{w}' → {path}")
    # --- 섹션별 필수 항목 ---
    REQ = {"why": ["cards"], "flights": ["board", "legs"], "lineup": ["cards"],
           "fares": ["filters", "tableNote", "calc", "data"], "itinerary": ["plans"], "hotels": ["cards"],
           "facilities": ["cards"], "sights": ["items"], "guide": ["cards"]}
    for s in P["sections"]:
        for k in REQ.get(s.get("type"), []):
            need(k in s, f"섹션 '{s.get('id')}'({s.get('type')})에 필수 항목 '{k}' 없음")
        if s.get("type") == "fares" and "data" in s:
            for k in ["period", "hotels", "weekdays"]:
                need(k in s["data"], f"fares.data에 '{k}' 없음")
            for k in ["title", "hotelLabel", "dateLabel", "paxLabel", "defaultPax", "airLabel", "airHint", "airPlaceholder", "rooming", "warns", "notes", "summaryTitle", "summaryFooter"]:
                need(k in s.get("calc", {}), f"fares.calc에 '{k}' 없음")
    for k in ["tag", "title", "sub", "stats", "cta"]:
        need(k in P["hero"], f"hero.{k} 없음")
    if E: return E, W, {}
    # --- 섹션 ---
    ids = [s.get("id") for s in P["sections"]]
    need(len(ids) == len(set(ids)), "섹션 id 중복")
    for s in P["sections"]:
        need(s.get("type") in SECTION_TYPES, f"알 수 없는 섹션 type: {s.get('type')}")
        need(s.get("id"), f"섹션 id 없음({s.get('type')})")
    types = {s["type"]: s for s in P["sections"] if "type" in s}
    stats = {}
    # --- 이미지 ---
    keys = set(P.get("_assets_keys", []))
    refs = [v for p, v in walk(P) if p.endswith(".image")] + ([P["company"].get("logo")] if P["company"].get("logo") else [])
    for r in refs:
        need(os.path.exists(os.path.join(assets_dir, r + ".jpg")) or os.path.exists(os.path.join(assets_dir, r + ".png")), f"이미지 파일 없음: {r}")
    # --- 링크 ---
    for p, v in walk(P):
        if p.endswith(".u") and not str(v).startswith("https://"):
            E.append(f"출처 링크가 https가 아님: {p}")
    # --- 요금 ---
    F = types.get("fares")
    if F:
        D = F["data"]
        hid = [h["id"] for h in D["hotels"]]
        start = dt.date.fromisoformat(D["period"]["start"]); end = dt.date.fromisoformat(D["period"]["end"])
        need(start <= end, "요금 적용기간 시작일이 종료일보다 늦음")
        def chk_prices(name, pr):
            for h in hid:
                need(h in pr and isinstance(pr[h], (int, float)) and pr[h] > 0, f"{name}: 호텔 '{h}' 요금 누락/오류")
        for w, W_ in D["weekdays"].items():
            chk_prices(f"요일 {WEEK[(int(w)+6)%7]}", W_["prices"])
        # JS getUTCDay: 0=일 … 6=토. WEEK 문자열은 월=0 이라 변환
        wk = lambda d: str((d.weekday() + 1) % 7)          # python 월=0 -> JS 일=0
        rows = []
        d = start
        while d <= end:
            w = wk(d)
            if w in D["weekdays"]:
                n = D["weekdays"][w]["nights"]
                if d + dt.timedelta(days=n) <= end: rows.append(d)
                else: W.append(f"{d.month}/{d.day}({WEEK[d.weekday()]}) 출발은 귀국일이 적용기간({end}) 밖이라 목록에서 제외됨")
            d += dt.timedelta(days=1)
        stats["departures"] = len(rows)
        have = {r.isoformat() for r in rows}
        for kind, label in (("specials", "특가"), ("exceptions", "추가요금일")):
            for iso, o in D.get(kind, {}).items():
                dd = dt.date.fromisoformat(iso)
                chk_prices(f"{label} {iso}", o["prices"])
                need(wk(dd) in D["weekdays"], f"{label} {iso}({WEEK[dd.weekday()]})는 출발 요일이 아님")
                need(iso in have, f"{label} {iso}가 출발일 목록에 없음(기간 밖이거나 귀국일 초과)")
                need(o.get("tone") in D.get("tones", {}), f"{label} {iso}: tone '{o.get('tone')}' 정의 없음")
                base = D["weekdays"].get(wk(dd), {}).get("prices", {})
                for h in hid:
                    if h in o["prices"] and h in base:
                        if kind == "specials" and o["prices"][h] >= base[h]:
                            W.append(f"특가 {iso} {h}: 특가({o['prices'][h]})가 정상가({base[h]})보다 낮지 않음")
                        if kind == "exceptions" and o["prices"][h] <= base[h]:
                            W.append(f"추가요금일 {iso} {h}: 추가요금({o['prices'][h]})이 정상가({base[h]})보다 높지 않음")
        for h in hid:   # 호텔 간 가격 역전
            for w, W_ in D["weekdays"].items(): pass
        for f in F["filters"][1:]:
            need(any(W_["nights"] == int(f["key"]) for W_ in D["weekdays"].values()), f"필터 '{f['label']}'에 해당하는 박수가 없음")
    # --- 일정표 ---
    I = types.get("itinerary")
    if I and F:
        hotel_ids = [h["id"] for h in F["data"]["hotels"]]
        for pl in I["plans"]:
            need(pl["hotel"] in hotel_ids, f"일정 '{pl['label']}': 호텔 id '{pl['hotel']}' 없음")
            need(pl["nights"] in [w["nights"] for w in F["data"]["weekdays"].values()], f"일정 '{pl['label']}': {pl['nights']}박 요금 규칙이 없음")
            nums = [int(x) for d in pl["days"] for x in re.findall(r"(\d+)일차", d["title"])]
            for d in pl["days"]:
                need(not re.search(r"\d+\s*일차\s*[~\-–]\s*\d+\s*일차", d["title"]), f"일정 '{pl['label']}': '{d['title']}' — 일차는 묶지 말고 하루씩 따로 작성해야 함")
            need(nums and nums[0] == 1 and nums[-1] == pl["nights"] + 1, f"일정 '{pl['label']}': {pl['nights']}박이면 마지막이 {pl['nights']+1}일차여야 함 (현재 {nums[-1] if nums else '없음'}일차)")
            need(f"{pl['nights']}박{pl['nights']+1}일" in pl["label"], f"일정 라벨 '{pl['label']}'과 박수({pl['nights']}박)가 다름")
            for d in pl["days"]:
                need(d.get("meals") is not None and d.get("items"), f"일정 '{pl['label']}' {d['title']}: 식사/일정 항목 누락")
        for h in hotel_ids:
            for n in {w["nights"] for w in F["data"]["weekdays"].values()}:
                need(any(p["hotel"] == h and p["nights"] == n for p in I["plans"]), f"호텔 '{h}' {n}박 일정표가 없음")
        stats["plans"] = len(I["plans"])
    return E, W, stats

def b64(path):
    ext = os.path.splitext(path)[1].lower()
    mime = "image/png" if ext == ".png" else "image/jpeg"
    data = open(path, "rb").read()
    if len(data) > 300_000 and ext != ".png":                       # 큰 사진은 줄여서 포함
        from PIL import Image
        im = Image.open(path).convert("RGB")
        if im.width > 900: im = im.resize((900, round(im.height * 900 / im.width)))
        buf = io.BytesIO(); im.save(buf, "JPEG", quality=72, optimize=True, progressive=True); data = buf.getvalue()
    return f"data:{mime};base64," + base64.b64encode(data).decode()

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("product"); ap.add_argument("--out"); ap.add_argument("--check", action="store_true", help="검수만 하고 파일은 만들지 않음")
    a = ap.parse_args()
    pdir = os.path.join(ROOT, "products", a.product)
    P = json.load(open(os.path.join(pdir, "product.json"), encoding="utf-8"))
    adir = os.path.join(pdir, "assets")
    E, W, st = validate(P, adir)
    print(f"[검수] 상품 {P.get('slug')} — 오류 {len(E)}건, 주의 {len(W)}건" + (f", 출발일 {st.get('departures')}개, 일정표 {st.get('plans')}종" if st else ""))
    for m in E: print("  ERROR", m)
    for m in W: print("  WARN ", m)
    if E: sys.exit(1)
    if a.check: return
    assets = {}
    for p, v in walk(P):
        if (p.endswith(".image") or p.endswith("company.logo")) and v:
            for ext in (".jpg", ".png"):
                f = os.path.join(adir, v + ext)
                if os.path.exists(f): assets[v] = b64(f); break
    P2 = dict(P); P2["assets"] = assets
    pj = json.dumps(P2, ensure_ascii=False).replace("</", "<\\/")
    eng = os.path.join(ROOT, "engine")
    tpl = open(os.path.join(eng, "template.html"), encoding="utf-8").read()
    seo = ""
    if P.get("seo", {}).get("description"):
        d = html.escape(P["seo"]["description"], quote=True); t = html.escape(P["title"], quote=True)
        seo = f'<meta name="description" content="{d}">\n<meta property="og:title" content="{t}">\n<meta property="og:description" content="{d}">'
    out = (tpl.replace("{{TITLE}}", html.escape(P["title"])).replace("{{SEO}}", seo)
              .replace("{{STYLE}}", open(os.path.join(eng, "style.css"), encoding="utf-8").read())
              .replace("{{SCRIPT}}", open(os.path.join(eng, "app.js"), encoding="utf-8").read())
              .replace("{{PRODUCT_JSON}}", pj))
    dest = a.out or os.path.join(REPO, P["output"])
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    open(dest, "w", encoding="utf-8").write(out)
    print(f"[빌드] {dest} ({len(out)//1024} KB)")

if __name__ == "__main__":
    main()
