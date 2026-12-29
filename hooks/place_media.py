"""地点通的折叠地图按需创建，本地 WebP 照片预留尺寸后再延迟加载。"""

import json
from pathlib import Path
import re
import subprocess
from urllib.parse import unquote, urljoin, urlsplit

from mkdocs.exceptions import PluginError
from mkdocs.structure.files import File
from mkdocs.utils import get_relative_url
from selectolax.lexbor import LexborHTMLParser, create_tag

ROOT = Path(__file__).resolve().parents[1]
PHOTOS = "assets/images/地点通/"
# 首页直接复用已压缩的校内实拍。稳定文件名也让离线包只需挑出这三张。
FRONT = {
    PHOTOS + "济大主校区建筑/图书馆/图书馆-正面1.webp": "library",
    PHOTOS + "济大主校区建筑/操场/操场-南苑操场.webp": "track",
    PHOTOS + "济大主校区建筑/图书馆/图书馆-正面3.webp": "square",
}


def on_files(files, config, **kwargs):
    """生成正文预览图。用本轮 File 关联原图和预览，增量构建不会复用上次的文件清单。"""
    photos = [f for f in files if f.src_uri.startswith(PHOTOS) and f.src_uri.endswith(".webp")
              and f.abs_src_path and "内部地图/" not in f.src_uri]
    if not photos:
        return files
    try:
        process = subprocess.run(
            ["node", str(ROOT / "scripts/images/place-previews.mjs")],
            input=json.dumps([str(f.abs_src_path) for f in photos]), stdout=subprocess.PIPE,
            cwd=ROOT, encoding="utf-8", check=True,
        )
    except (OSError, subprocess.CalledProcessError) as error:
        raise PluginError("地点预览图生成失败，请确认已运行 npm ci，并核对原图。") from error
    previews = {}
    for source, name in zip(photos, json.loads(process.stdout), strict=True):
        if name is None:
            continue
        if not re.fullmatch(r"[0-9a-f]{32}\.webp", name):
            raise PluginError(f"地点预览图文件名无效 {name}")
        if name not in previews:
            cached = ROOT / ".cache/place-previews" / name
            preview = File.generated(config, "assets/place-previews/" + name, abs_src_path=str(cached))
            files.append(preview)
            previews[name] = preview
        source.ujn_preview = previews[name]
    for source in photos:
        if key := FRONT.get(source.src_uri):
            cover = getattr(source, "ujn_preview", source)
            files.append(File.generated(config, f"assets/images/campus-edition-{key}.webp",
                                        abs_src_path=cover.abs_src_path))
    print(f"[place] 已生成 {len(previews)} 张地点预览图")
    return files


def on_page_context(context, *, page, **kwargs):
    """正文里的原图链接已由插件生成，跳过它为所有页面注入的阻塞脚本和样式。

    仍由插件在 on_post_build 复制库文件。专用样式在正文模板中引入，
    page-assets.js 仅在当前页面有相册时加载库，兼容从首页即时导航进入。
    """
    page.meta["glightbox"] = False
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


def on_page_content(html, *, page, files, **kwargs):
    # glightbox 处理过的正文可能是完整文档。只剥掉插件添加的那一层，
    # 避免在文章内嵌套 html/head/body，同时保留公式、SVG 和代码的原始文本。
    start, end = "<html><head></head><body>", "</body></html>"
    if html.startswith(start) and html.endswith(end):
        html = html[len(start):-len(end)]
    if (not page.file.src_uri.startswith(("site-guide/", "green-book/academic/curriculum/"))
            or not ("<iframe" in html or "<img" in html)):
        return html

    # 与 mkdocs-glightbox 共用 HTML 解析器。只包裹地图本身，保留无脚本可用的外链。
    tree = LexborHTMLParser(html)
    for frame in tree.css("details > .iframe-wrapper > iframe[src]"):
        if urlsplit(frame.attrs["src"]).hostname not in {"surl.amap.com", "uri.amap.com"}:
            continue
        wrapper = frame.parent
        if not frame.attributes.get("title"):
            summary = wrapper.parent.css_first("summary")
            label = summary.text(strip=True).removeprefix("📍").strip() if summary else ""
            place = label.removeprefix("查看").removesuffix("地图")
            if not place or place == "在高德地图中查看":
                place = page.title
            frame.attrs["title"] = f"高德地图 · {place}"
        template = create_tag("template")
        template.attrs["data-ujn-map"] = ""
        template.insert_child(wrapper)
        wrapper.replace_with(template)

    for image in tree.css("img[src]"):
        # MkDocs 已将地址改写为相对于发布页面的 URL，只查找项目文件集中的照片。
        url = urlsplit(urljoin(page.url, image.attrs["src"]))
        path = unquote(url.path).lstrip("/")
        if url.scheme or url.netloc or not path.startswith((
                PHOTOS, "green-book/academic/appendix/培养方案/")):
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
        # 仅替换带原图入口的正文照片。自定义缩略图、楼层图和培养方案附件保留原样。
        preview = getattr(source, "ujn_preview", None)
        link = image.parent
        if (preview and link.tag == "a" and "glightbox" in link.attrs.get("class", "").split()
                and link.attrs.get("href") == image.attrs["src"] and "srcset" not in image.attributes):
            source = preview
            image.attrs["src"] = get_relative_url(preview.url, page.url)
        width, height = webp_size(source.abs_src_path)
        image.attrs["width"] = str(width)
        image.attrs["height"] = str(height)

    return tree.body.inner_html
