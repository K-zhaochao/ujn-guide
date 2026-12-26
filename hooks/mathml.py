"""在构建期排好简单公式。复杂 TeX 与旧浏览器继续用原有的 MathJax。"""

from html import escape, unescape
import re
from xml.etree import ElementTree

from latex2mathml.converter import convert


# arithmatex 的 generic 输出是只含文本的 span / div。代码示例的标签已转义。
FORMULA = re.compile(r'<(span|div) class="arithmatex">([^<]+)</\1>')
MATHML = "{http://www.w3.org/1998/Math/MathML}"
TAGS = {"math", "mrow", "mi", "mn", "mo", "mtext", "mfrac", "msub", "msup", "msubsup",
        "mroot", "msqrt", "munder", "mover", "munderover"}


def simple_mathml(markup):
    """仅接受纯数学标签和排版属性，链接、样式和未知命令交给原来的排版流程。"""
    root = ElementTree.fromstring(markup)
    return root.tag == MATHML + "math" and all(
        node.tag.startswith(MATHML) and node.tag[len(MATHML):] in TAGS
        and set(node.attrib) <= {"display", "stretchy"}
        and "\\" not in (node.text or "")
        for node in root.iter()
    )


def render(match):
    tag, value = match.groups()
    source = unescape(value).strip()
    block = tag == "div"
    opening, closing = (r"\[", r"\]") if block else (r"\(", r"\)")
    if not (source.startswith(opening) and source.endswith(closing)):
        return match.group()
    try:
        markup = convert(source[2:-2].strip(), display="block" if block else "inline")
        if not simple_mathml(markup):
            return match.group()
    except Exception:
        # latex2mathml 针对宏和语法错误抛出多种异常。保留源公式，避免页面丢失正文。
        return match.group()
    focus = ' tabindex="0" role="group" aria-label="公式"' if block else ""
    return f'<{tag} class="ujn-math" data-ujn-tex="{escape(source)}"{focus}>{markup}</{tag}>'


def on_page_content(html, **kwargs):
    return FORMULA.sub(render, html) if 'class="arithmatex"' in html else html
