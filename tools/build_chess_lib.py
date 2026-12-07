"""Turn chess.js's ESM build into a classic script for content scripts and workers (globalThis.ChessLib).

    npm pack chess.js@1.4.0 && tar xzf chess.js-1.4.0.tgz && python3 tools/build_chess_lib.py package/dist/esm/chess.js
"""
import sys
from pathlib import Path

src = Path(sys.argv[1]).read_text()
i = src.rindex("export {")
j = src.index("};", i)
names = src[i + len("export {"):j]
body = src[:i].replace("//# sourceMappingURL=chess.js.map", "") + "\nglobalThis.ChessLib = {" + names + "};\n"
out = ("// chess.js 1.4.0 (BSD-2-Clause, github.com/jhlywa/chess.js) as a classic script: globalThis.ChessLib.\n"
       "// Made by tools/build_chess_lib.py from the package's ESM build.\n(() => {\n" + body + "})();\n")
(Path(__file__).resolve().parents[1] / "extension" / "lib" / "chess.js").write_text(out)
