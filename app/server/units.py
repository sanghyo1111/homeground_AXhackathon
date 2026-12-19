"""원본 영수증 파일(PDF·PPTX·XLSX·이미지)을 AI가 읽을 이미지 단위로 나눈다. 로컬에서만 동작.

사용: python units.py <입력파일> <출력폴더>
출력(stdout): [{"id","label","file","caption"}] JSON
- PDF: 쪽마다 긴 변 MAX_SIDE 로 렌더링 (스캔·벡터 모두 같은 방식)
- PPTX: 슬라이드 순서대로 그림을 하나씩 꺼내고, 슬라이드 글자(날짜·용도 메모)를 caption 으로 붙인다
- XLSX: 그림마다 시트 이름과 셀 위치를 붙인다
"""
import io, json, os, re, sys, zipfile, posixpath
from PIL import Image, ImageOps

MAX_SIDE = 2400  # Claude 고해상도 한도(2576) 안쪽
Image.MAX_IMAGE_PIXELS = 200_000_000  # 압축 폭탄 방지 (스캔 PDF는 이보다 훨씬 작다)


def save(img, out_dir, uid):
    img = ImageOps.exif_transpose(img).convert("RGB")
    img.thumbnail((MAX_SIDE, MAX_SIDE))
    path = os.path.join(out_dir, uid + ".jpg")
    img.save(path, "JPEG", quality=88)
    return path


def pdf_units(path, out_dir, prefix):
    try:
        import pymupdf as fitz  # 새 이름. 옛 'fitz' 는 stdout 에 경고를 찍어 JSON 출력을 깨뜨림
    except ImportError:
        import fitz
    doc = fitz.open(path)
    units = []
    for i, page in enumerate(doc):
        zoom = MAX_SIDE / max(page.rect.width, page.rect.height)
        pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom))
        img = Image.open(io.BytesIO(pix.tobytes("png")))
        uid = f"{prefix}-p{i + 1}"
        units.append({"id": uid, "label": f"{i + 1}쪽", "file": save(img, out_dir, uid), "caption": ""})
    return units


def rels_of(z, part):
    d, b = posixpath.split(part)
    rel = posixpath.join(d, "_rels", b + ".rels")
    if rel not in z.namelist():
        return {}
    xml = z.read(rel).decode("utf8")
    out = {}
    resolve = lambda t: t.lstrip("/") if t.startswith("/") else posixpath.normpath(posixpath.join(d, t))
    for m in re.finditer(r'<Relationship [^>]*?Id="([^"]+)"[^>]*?Target="([^"]+)"', xml):
        out[m.group(1)] = resolve(m.group(2))
    for m in re.finditer(r'<Relationship [^>]*?Target="([^"]+)"[^>]*?Id="([^"]+)"', xml):
        out.setdefault(m.group(2), resolve(m.group(1)))
    return out


def open_media(z, name):
    try:
        return Image.open(io.BytesIO(z.read(name)))
    except Exception:
        return None  # emf/wmf 등 읽을 수 없는 그림은 건너뛴다


def pptx_units(path, out_dir, prefix):
    z = zipfile.ZipFile(path)
    pres = z.read("ppt/presentation.xml").decode("utf8")
    prels = rels_of(z, "ppt/presentation.xml")
    order = [prels[r] for r in re.findall(r'<p:sldId [^>]*r:id="([^"]+)"', pres) if r in prels]
    units = []
    for si, slide in enumerate(order):
        xml = z.read(slide).decode("utf8")
        caption = " ".join(t for t in re.findall(r"<a:t>([^<]*)</a:t>", xml) if t.strip())
        rels = rels_of(z, slide)
        pics = re.findall(r'<p:pic>.*?r:embed="([^"]+)".*?<a:off x="(\d+)" y="(\d+)"', xml, re.S)
        pics.sort(key=lambda p: (int(p[2]) // 2000000, int(p[1])))  # 위→아래, 왼→오른쪽
        for k, (rid, _x, _y) in enumerate(pics):
            img = open_media(z, rels.get(rid, ""))
            if img is None:
                continue
            uid = f"{prefix}-s{si + 1}-{k + 1}"
            units.append({"id": uid, "label": f"슬라이드 {si + 1} · 그림 {k + 1}", "file": save(img, out_dir, uid), "caption": caption})
    return units


def col_name(n):
    s = ""
    n += 1
    while n:
        n, r = divmod(n - 1, 26)
        s = chr(65 + r) + s
    return s


def xlsx_units(path, out_dir, prefix):
    z = zipfile.ZipFile(path)
    wb = z.read("xl/workbook.xml").decode("utf8")
    wrels = rels_of(z, "xl/workbook.xml")
    units = []
    for name, rid in re.findall(r'<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"', wb):
        sheet = wrels.get(rid)
        if not sheet or sheet not in z.namelist():
            continue
        for did in re.findall(r'<drawing [^>]*r:id="([^"]+)"', z.read(sheet).decode("utf8")):
            drawing = rels_of(z, sheet).get(did)
            if not drawing:
                continue
            dxml = z.read(drawing).decode("utf8")
            drels = rels_of(z, drawing)
            anchors = re.findall(r"<(?:xdr:)?from><(?:xdr:)?col>(\d+)</(?:xdr:)?col>.*?<(?:xdr:)?row>(\d+)</(?:xdr:)?row>.*?r:embed=\"([^\"]+)\"", dxml, re.S)
            for k, (c, r, emb) in enumerate(anchors):
                img = open_media(z, drels.get(emb, ""))
                if img is None:
                    continue
                uid = f"{prefix}-x{len(units) + 1}"
                units.append({"id": uid, "label": f"{name} 시트 · {col_name(int(c))}{int(r) + 1} 셀", "file": save(img, out_dir, uid), "caption": ""})
    return units


def main():
    src, out_dir = sys.argv[1], sys.argv[2]
    prefix = sys.argv[3] if len(sys.argv) > 3 else "u"
    os.makedirs(out_dir, exist_ok=True)
    ext = os.path.splitext(src)[1].lower()
    if ext == ".pdf":
        units = pdf_units(src, out_dir, prefix)
    elif ext == ".pptx":
        units = pptx_units(src, out_dir, prefix)
    elif ext in (".xlsx", ".xlsm"):
        units = xlsx_units(src, out_dir, prefix)
    else:
        units = [{"id": f"{prefix}-i1", "label": "사진", "file": save(Image.open(src), out_dir, f"{prefix}-i1"), "caption": ""}]
    sys.stdout.write(json.dumps(units, ensure_ascii=False))


if __name__ == "__main__":
    main()
