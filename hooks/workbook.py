"""只发布本地 XLSX 读取所需的浏览器模块与许可证。"""

from pathlib import Path

from mkdocs.exceptions import PluginError
from mkdocs.structure.files import File


def on_files(files, config, **kwargs):
    package = Path(__file__).resolve().parents[1] / "node_modules" / "fflate"
    for name, target in [("esm/browser.js", "fflate.js"), ("LICENSE", "fflate-LICENSE.txt")]:
        path = package / name
        if not path.is_file():
            raise PluginError("缺少 XLSX 解压模块，请先在仓库根目录运行 npm ci。")
        files.append(File.generated(config, f"assets/workbook/{target}", abs_src_path=str(path)))
    return files
