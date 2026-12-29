"""折叠地图使用本地校区示意图，实拍照片按显示尺寸加载 WebP，保留原始附件。"""

from html import escape
import json
from pathlib import Path
import re
import subprocess
from urllib.parse import unquote, urljoin, urlsplit

from mkdocs.exceptions import PluginError
from mkdocs.structure.files import File
from mkdocs.utils import get_relative_url
from selectolax.lexbor import LexborHTMLParser

ROOT = Path(__file__).resolve().parents[1]
PHOTOS = "assets/images/地点通/"
PETS = "assets/images/宠物收集录/猫猫图集/"
DIAGRAMS = ("assets/images/校历/", "assets/images/资助管理流程图/")
# 首页复用校内实拍。使用独立文件名便于离线包只收录相应预览。
FRONT = {
    PHOTOS + "济大主校区建筑/图书馆/图书馆-正面1.webp": "library",
    PHOTOS + "济大主校区建筑/操场/操场-南苑操场.webp": "track",
    PHOTOS + "济大主校区建筑/图书馆/图书馆-正面3.webp": "square",
}


def section_images(files, config):
    folder = ROOT / ".cache/section-images"
    process = subprocess.run(
        ["node", str(ROOT / "scripts/images/sections.mjs"), str(Path(config.docs_dir) / "assets/images"), str(folder)],
        stdout=subprocess.PIPE, cwd=ROOT, encoding="utf-8", check=True,
    )
    for name in json.loads(process.stdout):
        if not re.fullmatch(r"[a-z-]+\.webp", name):
            raise PluginError(f"栏目题图文件名无效 {name}")
        files.append(File.generated(config, "assets/images/sections/" + name, abs_src_path=str(folder / name)))


def on_files(files, config, **kwargs):
    """按原图生成多档预览。File 关联仅限本轮，增量构建不会拿到上次的资源。"""
    photos = [f for f in files if f.src_uri.startswith((PHOTOS, PETS)) and f.src_uri.endswith(".webp")
              and f.abs_src_path and "内部地图/" not in f.src_uri and "/thumbs/" not in f.src_uri]
    if not photos:
        return files
    try:
        section_images(files, config)
        process = subprocess.run(
            ["node", str(ROOT / "scripts/images/place-previews.mjs")],
            input=json.dumps([str(f.abs_src_path) for f in photos]), stdout=subprocess.PIPE,
            cwd=ROOT, encoding="utf-8", check=True,
        )
    except (OSError, subprocess.CalledProcessError) as error:
        raise PluginError("照片预览生成失败，请确认已运行 npm ci，并核对原图。") from error
    previews = {}
    for source, names in zip(photos, json.loads(process.stdout), strict=True):
        folder = "pet-previews" if source.src_uri.startswith(PETS) else "place-previews"
        variants = {}
        for name in names:
            if not re.fullmatch(r"[0-9a-f]{32}\.webp", name):
                raise PluginError(f"照片预览文件名无效 {name}")
            uri = f"assets/{folder}/{name}"
            if uri not in previews:
                cached = ROOT / ".cache/place-previews" / name
                preview = File.generated(config, uri, abs_src_path=str(cached))
                files.append(preview)
                previews[uri] = preview
            image = previews[uri]
            width, _ = webp_size(image.abs_src_path)
            variants[width] = image
        if variants:
            # 较小的投稿保留原有分辨率上限，不因只有一档缩略图而在大屏上发糊。
            width, height = webp_size(source.abs_src_path)
            if max(variants) < width <= 960 and height <= 1600:
                variants[width] = source
            source.ujn_variants = variants
            source.ujn_preview = variants[max(variants)]
        if key := FRONT.get(source.src_uri):
            for width, suffix in ((400, "-sm"), (720, "-md"), (960, "")):
                cover = variants.get(width, getattr(source, "ujn_preview", source))
                files.append(File.generated(config, f"assets/images/campus-edition-{key}{suffix}.webp",
                                            abs_src_path=cover.abs_src_path))
    print(f"[place] 已为 {len(photos)} 张地点与图鉴照片生成 {len(previews)} 张自适应预览")
    return files


def on_page_context(context, *, page, **kwargs):
    """正文里的原图链接已由插件生成，跳过它为所有页面注入的阻塞脚本和样式。

    仍由插件在 on_post_build 复制库文件。专用样式在正文模板中引入，
    page-assets.js 仅在当前页面有相册时加载库，兼容从首页即时导航进入。
    """
    page.meta["glightbox"] = False
    if page.is_homepage:
        # 首屏预加载与无脚本页面共用同一份候选图和尺寸。
        cover = LexborHTMLParser(page.content).css_first("[data-home-scene] noscript img[srcset][sizes]")
        if cover:
            context["journal_cover"] = {key: cover.attrs[key] for key in ("srcset", "sizes")}
    return context


def webp_size(path):
    """读取 WebP 首块的画布尺寸，不解码图像。支持有损、无损与扩展容器。"""
    with Path(path).open("rb") as file:
        header = file.read(30)
    if header[:4] == b"RIFF" and header[8:12] == b"WEBP":
        kind, data = header[12:16], header[20:]
        if kind == b"VP8X" and len(data) == 10:
            return (int.from_bytes(data[4:7], "little") + 1, int.from_bytes(data[7:], "little") + 1)
        if kind == b"VP8L" and len(data) >= 5 and data[0] == 0x2F:
            bits = int.from_bytes(data[1:5], "little")
            return ((bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1)
        if kind == b"VP8 " and len(data) == 10 and data[3:6] == b"\x9d\x01\x2a":
            width = int.from_bytes(data[6:8], "little") & 0x3FFF
            height = int.from_bytes(data[8:], "little") & 0x3FFF
            if width and height:
                return width, height
    raise ValueError(f"无法识别 WebP 图片尺寸：{path}")


def local_path(page, src):
    url = urlsplit(urljoin(page.url, src))
    return "" if url.scheme or url.netloc else unquote(url.path).lstrip("/")


def set_dimensions(image, source):
    if "width" not in image.attributes and "height" not in image.attributes:
        width, height = webp_size(source.abs_src_path)
        image.attrs["width"] = str(width)
        image.attrs["height"] = str(height)


def gallery_cards(tree, page, files):
    """保留卡片的原图清单，弹窗与封面分开选图。旧清单或自定义缩略图也可以独立使用。"""
    for card in tree.css("#pet-deck .pet-card[data-photos]"):
        originals = card.attrs["data-photos"].split("|")
        previews = []
        for url in originals:
            path = local_path(page, url)
            source = files.get_file_from_path(path) if path.startswith(PETS) else None
            preview = getattr(source, "ujn_preview", None)
            previews.append(get_relative_url(preview.url, page.url) if preview and preview != source else url)
        if previews != originals:
            card.attrs["data-previews"] = "|".join(previews)

        image = card.css_first("img[data-pet-src]")
        if not image:
            continue
        thumb_url = image.attrs["data-pet-src"]
        path = local_path(page, thumb_url)
        if not path.startswith(PETS + "thumbs/") or not path.endswith(".webp"):
            continue
        thumb = files.get_file_from_path(path)
        source = files.get_file_from_path(path.replace("/thumbs/", "/"))
        if not thumb or not thumb.abs_src_path:
            continue
        # 不把整套 srcset 放进未翻到的卡片，浏览器会提前请求它们。
        small = getattr(source, "ujn_variants", {}).get(400)
        if small and Path(small.abs_src_path).stat().st_size < Path(thumb.abs_src_path).stat().st_size:
            thumb = small
            image.attrs["data-pet-src"] = get_relative_url(thumb.url, page.url)
        set_dimensions(image, thumb)
        for fallback in card.css("noscript img[src]"):
            if fallback.attrs["src"] == thumb_url:
                fallback.attrs["src"] = image.attrs["data-pet-src"]
                set_dimensions(fallback, thumb)


def page_images(tree, page, files):
    for image in tree.css("img[src]"):
        path = local_path(page, image.attrs["src"])
        if not path.startswith((PHOTOS, PETS, "green-book/academic/appendix/培养方案/",
                                "assets/images/社团与组织/", *DIAGRAMS)):
            continue
        if "loading" not in image.attributes:
            image.attrs["loading"] = "lazy"
        if not files or not path.lower().endswith(".webp"):
            continue
        if "width" in image.attributes or "height" in image.attributes:
            continue
        source = files.get_file_from_path(path)
        if not source or not source.abs_src_path:
            continue
        # 仅替换带原图入口的正文实拍。楼层图、校历与流程图保留完整像素。
        preview = getattr(source, "ujn_preview", None)
        link = image.parent
        linked = (link.tag == "a" and "glightbox" in link.attrs.get("class", "").split()
                  and link.attrs.get("href") == image.attrs["src"])
        if linked and (path.endswith("校区地图.webp") or path.startswith(DIAGRAMS)):
            link.attrs["data-ujn-diagram"] = ""
        if preview and linked and "srcset" not in image.attributes:
            variants = source.ujn_variants
            if len(variants) > 1:
                image.attrs["srcset"] = ", ".join(
                    f"{get_relative_url(item.url, page.url)} {width}w" for width, item in sorted(variants.items())
                )
                # 支持 auto 的浏览器能精确匹配实际栏宽。其余浏览器按手机单列或桌面栏宽选择。
                auto = "auto, " if image.attrs.get("loading") == "lazy" else ""
                image.attrs["sizes"] = auto + "(max-width: 774px) calc(100vw - 34px), 740px"
            source = preview
            image.attrs["src"] = get_relative_url(preview.url, page.url)
        set_dimensions(image, source)
        if "decoding" not in image.attributes:
            image.attrs["decoding"] = "async"


# 没有独立楼号的房间或店铺，用有据可查的建筑作参照，不把参照点冒充目的地。
MAP_REFERENCES = {
    ("main", "canteen-1", "学府宴"): ("c1", "学府宴在第1食堂旁，图中标出食堂。"),
    ("main", "halls", "第5学术报告厅"): ("t10", "第5学术报告厅在第10教学楼二楼，图中标出教学楼。"),
    ("main", "express", "南苑邮政快递站"): (None, "此站已拆除，仅保留旧址资料。取件请以物流通知为准。"),
    # 原稿中小吃街 (36.614364, 116.964391) 与九教 (36.614121, 116.963791)
    # 的高德分享点相差约 60 米。示意图不按比例绘制，不用经纬度推算入口像素。
    ("main", "other", "小吃街"): (
        "t9", "图中标出第9教学楼。小吃街的高德分享点在九教东北侧，直线约 60 米。可对照下方照片中的「学子超市」招牌找入口。",
    ),
    ("main", "other", "校园卡业务部"): ("hall2", "校园卡业务部在第2学术报告厅对面，图中标出报告厅。"),
    ("shungeng", "other", "移动 & 联通营业厅"): ("mobile", "图中标出营业厅所在区域，请以现场门牌为准。"),
    ("shungeng", "dormitories", "济大小语种学生公寓"): ("staff", "图中标出附近的教师公寓，具体楼址请查看高德地图。"),
}


def place_preview(wrapper, page, campus, plan):
    """第三方分享页可能重定向到 HTTP。以同源示意图替换内嵌页，原外链仍能单独打开。"""
    details = wrapper.parent
    summary = details.css_first("summary")
    text = summary.text(strip=True).removeprefix("📍").strip() if summary else ""
    label = text.removeprefix("查看").removesuffix("地图").strip()
    name = "主校区" if campus == "main" else "舜耕校区"
    slug = Path(page.file.src_uri).stem
    overview = not label or text == "在高德地图中查看"
    if overview and summary:
        summary.replace_with(LexborHTMLParser(f"<summary>查看{name}地图</summary>").css_first("summary"))
    points = [point for group in plan["points"].values() for point in group]
    selected = []
    note = ""
    if not overview:
        # 合并小节中的学25、学28有不同的分享链接。学36、学37则共用一个入口。
        selected = [p for p in points if p[4] == slug and label == p[1]]
        if not selected:
            selected = [p for p in points if p[4] == slug and len(p) > 5 and p[5].split("（")[0] == label]
        if not selected:
            reference, note = MAP_REFERENCES.get((campus, slug, label), (None, ""))
            if reference:
                selected = [next(p for p in points if p[0] == reference)]
            if not selected and not note:
                note = "这里显示校区总览，具体位置请打开高德地图查看。"

    src = get_relative_url(f"assets/images/map-{campus}.svg", page.url)
    original = get_relative_url(f"{PHOTOS}济大{name}建筑/{name}地图.webp", page.url)
    target = get_relative_url("site-guide/map/", page.url)
    width, height = plan["width"], plan["height"]
    markers, links = [], []
    for code, title, x, y, *_ in selected:
        point = f"{campus}-{code}"
        left = f"{100*x/width:.4f}"
        top = " near-top" if y < height * .4 else ""
        markers.append(f'<span class="place-marker{top}" data-point="{point}" '
                       f'style="left:{left}%;top:{100*y/height:.4f}%;--pin-x:{left}cqw">{escape(title)}</span>')
        caption = title if len(selected) > 1 else "校区地图"
        links.append(f'<a href="{target}#{point}" aria-label="在{name}地图查看{escape(title)}">{escape(caption)}</a>')
    if not links:
        links.append(f'<a href="{target}#{campus}">校区地图</a>')

    url = wrapper.css_first("iframe").attrs["src"]
    external = next((link for link in details.css("a[href]") if link.attrs["href"] == url), None)
    if external is not None:
        external.attrs["rel"] = "noopener noreferrer"
        external.attrs["target"] = "_blank"
        # 原文外链的彩色链条由统一的外链箭头代替，链接和自定义文字保留。
        first = external.first_child
        if first and first.is_text_node and first.text().startswith("🔗 "):
            first.replace_with(first.text().removeprefix("🔗 "))
        links.append(external.html)
        parent = external.parent
        external.decompose()
        if parent.tag == "p" and not parent.child and not parent.text(strip=True):
            parent.decompose()
    else:
        links.append(f'<a href="{escape(url)}" target="_blank" rel="noopener noreferrer">在高德地图中打开</a>')
    hint = f'<p class="place-note">{escape(note)}</p>' if note else ""
    result = LexborHTMLParser(
        f'<div class="place-map" data-pagefind-ignore>'
        f'<div class="place-view" data-ujn-map="{campus}" data-original="{original}"><div class="place-sheet">'
        f'<img loading="lazy" decoding="async" alt="{name}示意图" src="{src}" width="{width}" height="{height}">'
        f'{"".join(markers)}</div></div>{hint}'
        f'<div class="place-links">{"".join(links)}</div></div>'
    )
    wrapper.replace_with(result.css_first(".place-map"))


def on_page_content(html, *, page, files, **kwargs):
    # glightbox 处理过的正文可能是完整文档。只剥掉插件添加的那一层，
    # 避免在文章内嵌套 html/head/body，同时保留公式、SVG 和代码的原始文本。
    start, end = "<html><head></head><body>", "</body></html>"
    if html.startswith(start) and html.endswith(end):
        html = html[len(start):-len(end)]
    if (not page.file.src_uri.startswith(("site-guide/", "green-book/academic/curriculum/", "pets/",
                                          "clubs/societies/", "school-calendar", "green-book/scholarship/"))
            or not ("<iframe" in html or "<img" in html)):
        return html

    tree = LexborHTMLParser(html)
    campus = re.fullmatch(r"site-guide/(main|shungeng)-campus/[^/]+\.md", page.file.src_uri)
    if campus and "<iframe" in html:
        plan = json.loads(Path(__file__).with_name("campus-points.json").read_text(encoding="utf-8"))[campus[1]]
        for frame in tree.css("details > .iframe-wrapper > iframe[src]"):
            parsed = urlsplit(frame.attrs["src"])
            if parsed.scheme == "https" and parsed.hostname in {"surl.amap.com", "uri.amap.com"}:
                place_preview(frame.parent, page, campus[1], plan)

    if page.file.src_uri == "pets/index.md" and files:
        gallery_cards(tree, page, files)
    else:
        page_images(tree, page, files)
    return tree.body.inner_html
