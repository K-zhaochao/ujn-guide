"""将 Vue 单文件组件编译到缓存目录。只发布确定属于当前构建的静态资源。"""

from pathlib import Path
import json
import subprocess

from mkdocs.exceptions import PluginError
from mkdocs.structure.files import File


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / ".cache" / "campus-ui"
PREFIX = "assets/campus-ui/"


def initial_assets(manifest):
    """即时导航要保留所有组件共用的样式。异步脚本保持按需加载。"""
    seen = set()
    styles, bundles = [], []

    def visit(key):
        if key in seen:
            return
        seen.add(key)
        chunk = manifest[key]
        for child in chunk.get("imports", []):
            visit(child)
        for name in chunk.get("css", []):
            if PREFIX + name not in styles:
                styles.append(PREFIX + name)
        bundles.append(PREFIX + chunk["file"])

    visit("src/main.js")
    if "style.css" in manifest:
        styles.append(PREFIX + manifest["style.css"]["file"])
    entry = bundles.pop()
    shared = bundles.copy()
    # 只在直接打开首页时预取日程与题图。沿用 seen 避免再次请求壳组件已有的依赖。
    for component in ("DayAgenda", "HomeScene"):
        key = f"src/components/{component}.vue"
        if key in manifest:
            visit(key)
    return {"entry": entry, "imports": shared, "home": bundles[len(shared):], "styles": styles}


def on_files(files, config, **kwargs):
    vite = ROOT / "node_modules" / "vite" / "bin" / "vite.js"
    if not vite.is_file():
        raise PluginError("找不到 Vue 构建工具，请在仓库根目录运行 npm ci。")
    try:
        subprocess.run(["node", str(vite), "build", "--config", "ui/vite.config.mjs"], cwd=ROOT, check=True)
        manifest = json.loads((OUTPUT / ".vite/manifest.json").read_text(encoding="utf-8"))
        config.extra["campus_ui"] = initial_assets(manifest)
    except (OSError, subprocess.CalledProcessError, ValueError, KeyError) as exc:
        raise PluginError(f"Vue 组件构建失败：{exc}") from exc
    for path in sorted(OUTPUT.iterdir()):
        if path.is_file() and path.suffix in {".js", ".css", ".txt"}:
            files.append(File.generated(config, PREFIX + path.name, abs_src_path=str(path)))
    return files


def on_env(env, config, **kwargs):
    env.globals["campus_ui"] = config.extra["campus_ui"]
    return env
