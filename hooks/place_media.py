"""地点通的折叠地图按需创建，本地 WebP 照片预留尺寸后再延迟加载。"""

from urllib.parse import unquote, urljoin, urlsplit

from selectolax.lexbor import LexborHTMLParser, create_tag

try:
    from PIL import Image
except ImportError:  # 精简的本地预览环境不装图片工具时，仍可延迟加载。
    Image = None


def on_page_content(html, *, page, files, **kwargs):
    if not page.file.src_uri.startswith("site-guide/") or not ("<iframe" in html or "<img" in html):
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
        if url.scheme or url.netloc or not path.startswith("assets/images/地点通/"):
            continue
        if "loading" not in image.attributes:
            image.attrs["loading"] = "lazy"
        if Image is None or not path.lower().endswith(".webp"):
            continue
        if "width" in image.attributes or "height" in image.attributes:
            continue
        source = files.get_file_from_path(path)
        if not source or not source.abs_src_path:
            continue
        with Image.open(source.abs_src_path) as photo:
            image.attrs["width"] = str(photo.width)
            image.attrs["height"] = str(photo.height)

    return tree.body.inner_html
