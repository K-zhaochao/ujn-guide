"""从本地 NotoSerifCJK-Bold.ttc 生成校刊标题所需的简体中文 WOFF2 子集。

使用已安装 fonttools[woff] 的 Python 执行
python scripts/site/build_serif_font.py /path/to/NotoSerifCJK-Bold.ttc
"""
import argparse
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]


def characters():
    pieces = ["济南大学校园通首页今日日程学期校历常用服务完整课表星期一二三四五六日下一节第周月年考试还有天"]
    for md in (ROOT / "docs").rglob("*.md"):
        text = md.read_text(encoding="utf-8")
        pieces.extend(re.findall(r"^(?:#{1,3} |title: )(.+)$", text, re.M))
        pieces.extend(re.findall(r"<h[123]\b[^>]*>(.*?)</h[123]>", text, re.S))
    for vue in (ROOT / "ui/src").rglob("*.vue"):
        pieces.append(vue.read_text(encoding="utf-8").partition("<template>")[2])
    pieces.append((ROOT / "mkdocs.yml").read_text(encoding="utf-8"))
    return "".join(sorted(set(re.findall(r"[\u3400-\u9fff，、。·《》【】（）]", "".join(pieces)))))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("ttc", type=Path)
    opts = cli.parse_args()
    chars = characters()
    target = ROOT / "docs/assets/fonts/campus-serif.woff2"
    subprocess.run([sys.executable, "-m", "fontTools.subset", str(opts.ttc), "--font-number=2",
                    "--flavor=woff2", "--no-hinting", "--name-IDs=0,1,2,3,4,5,6,13,14",
                    "--text=" + chars, "--output-file=" + str(target)], check=True)
    print(f"{len(chars)} 字 · {target.stat().st_size / 1024:.0f} KiB")
