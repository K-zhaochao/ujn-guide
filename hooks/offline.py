"""把已发布的正文、静态工具和 Pagefind 整合为一个可选下载，不抓取网络资源。"""

from base64 import b64encode
from gzip import GzipFile
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
from urllib.parse import quote


# 明确列出范围，不把大图、源映射、外站数据、二进制附件或开发文件装进离线包。
TEXT = {
    ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
    ".json": "application/json", ".xml": "application/xml", ".svg": "image/svg+xml",
    ".webmanifest": "application/manifest+json", ".txt": "text/plain",
}
BINARY = {".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2"}
PATTERNS = (
    "**/index.html", "manifest.webmanifest", "sitemap.xml", "assets/ujn-logo.webp",
    "assets/images/library-dusk-sm.webp", "assets/images/campus-edition-*.webp", "assets/images/student-life.webp",
    "assets/images/map-model.webp", "assets/images/campus-walk.webp",
    # 旧图标和未被样式引用的全尺寸背景仍在原地址发布，无需在每份离线包中重复保存。
    "assets/images/*.svg", "assets/images/app-ujn-*.png", "assets/images/app-ujn-128.webp",
    "assets/images/sections/*.webp", "assets/images/校历/*.webp", "assets/fonts/*.woff2", "assets/fonts/NOTICE.txt",
    "assets/stylesheets/*.css", "assets/javascripts/bundle.*.js", "assets/javascripts/glightbox*.js",
    "assets/workbook/fflate.js", "assets/workbook/fflate-LICENSE.txt",
    "assets/campus-ui/*.js", "assets/campus-ui/*.css", "assets/campus-ui/*.txt",
    "assets/place-thumbs/*.webp",
    "assets/zongce-calculator/*.css", "assets/zongce-calculator/*.js", "assets/zongce-calculator/*.txt",
    "assets/library/catalogue.json", "site-guide/finder.json", "phone-book/finder.json", "clubs/finder.json",
    "site-guide/main-campus/library-shelves/rooms.json",
    "green-book/academic/curriculum/programs.json",
    "javascripts/*.js", "pets/gallery.js", "pagefind/pagefind.js", "pagefind/pagefind-worker.js",
    "pagefind/pagefind-entry.json", "pagefind/**/*.pf_*", "pagefind/*.pagefind",
)


def build_package(root: Path):
    files = sorted({file for pattern in PATTERNS for file in root.glob(pattern) if file.is_file()})
    pages = total = 0
    output = BytesIO()
    # 每行一条，浏览器可以边解压边存，避免在手机中同时展开所有 HTML。
    with GzipFile(fileobj=output, mode="wb", compresslevel=6, mtime=0) as archive:
        for file in files:
            path = file.relative_to(root).as_posix()
            if file.name == "index.html":
                pages += 1
                path = path[:-len("index.html")]
            raw = file.read_bytes()
            total += len(raw)
            if file.suffix in TEXT:
                content = raw.decode("utf-8")
                mime = TEXT[file.suffix] + "; charset=utf-8"
            else:
                content = b64encode(raw).decode("ascii")
                mime = BINARY.get(file.suffix, "application/octet-stream")
            entry = [quote(path, safe="/!~*'()"), mime, content]
            archive.write((json.dumps(entry, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8"))
    data = output.getvalue()
    info = {"format": 1, "pages": pages, "files": len(files), "size": total, "download": len(data),
            "version": sha256(data).hexdigest()}
    (root / "campus-pack.bin").write_bytes(data)
    (root / "campus-pack.json").write_text(json.dumps(info, separators=(",", ":")), encoding="utf-8")
    return info


def on_post_build(config, **kwargs):
    root = Path(config["site_dir"])
    if not (root / "pagefind/pagefind-entry.json").exists():
        raise ValueError("离线包需要先完成 Pagefind 索引")
    info = build_package(root)
    print(f"[offline] 已生成 {info['pages']} 页离线包，下载大小 {info['download'] / 1024 ** 2:.1f} MiB")


if __name__ == "__main__":
    on_post_build({"site_dir": Path(__file__).resolve().parents[1] / "site"})
