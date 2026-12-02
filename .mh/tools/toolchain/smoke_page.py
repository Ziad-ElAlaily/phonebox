"""Builds the HTML page that webview-smoke.sh loads in the emulator's WebView.

Each JS file is inlined into its own <script> tag, so a syntax error in one file is reported
with its real message instead of the muted "Script error." that file:// script tags give.
The page writes SMOKE_* marker lines to the console, which the Browser forwards to logcat:
  SMOKE_UA <user agent>          engine identification
  SMOKE_ERROR <message> @<file>:<line>
  SMOKE_LOADED <file>            the file parsed and its top level ran without throwing
  SMOKE_FAILED <file>            it raised a SMOKE_ERROR (syntax error or top-level throw)
  SMOKE_DONE errors=<n>          after load, the wait and the optional init expression

Usage: python3 -I smoke_page.py --out page.html [--fixture BODY.html] [--init EXPR] [--wait-ms N] FILE.js...
"""
import argparse
import html
import json
import os

PAGE_HEAD = """<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>smoke</title>
<script>
var smokeErrors = 0, smokeErrorsBefore = 0;
function smokeLog(line) { console.log(line); }
window.onerror = function (message, file, line) {
  smokeErrors++;
  smokeLog('SMOKE_ERROR ' + message + ' @' + (file || '?') + ':' + line);
};
smokeLog('SMOKE_UA ' + navigator.userAgent);
</script>
</head><body>
"""

PAGE_TAIL = """<script>
window.addEventListener('load', function () {
  setTimeout(function () {
    var init = %(init)s;
    if (init) {
      try {
        var result = (0, eval)(init);
        smokeLog('SMOKE_INIT ' + String(result));
        if (result === false) { smokeErrors++; smokeLog('SMOKE_ERROR init returned false @init:0'); }
      } catch (e) {
        smokeErrors++;
        smokeLog('SMOKE_ERROR init threw ' + e + ' @init:0');
      }
    }
    smokeLog('SMOKE_DONE errors=' + smokeErrors);
  }, %(wait_ms)d);
});
</script>
</body></html>
"""


def inline_script(path):
    """Returns one file's <script> tag between markers that tell whether it raised an error."""
    with open(path, encoding="utf-8") as source:
        code = source.read()
    # "</script" would end the tag early; "<\/script" means the same inside JS strings and regexes.
    code = code.replace("</script", "<\\/script")
    name = os.path.basename(path)
    return (
        "<script>smokeErrorsBefore = smokeErrors;</script>\n"
        "<script>\n//# sourceURL=%s\n%s\n</script>\n"
        "<script>smokeLog((smokeErrors === smokeErrorsBefore ? 'SMOKE_LOADED ' : 'SMOKE_FAILED ') + %s);</script>\n"
        % (html.escape(name), code, json.dumps(name))
    )


def build_page(scripts, init, wait_ms, fixture_html=""):
    parts = [PAGE_HEAD, fixture_html]
    parts.extend(inline_script(path) for path in scripts)
    parts.append(PAGE_TAIL % {"init": json.dumps(init or ""), "wait_ms": wait_ms})
    return "".join(parts)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", required=True)
    parser.add_argument("--init", default="", help="JS expression evaluated after load")
    parser.add_argument("--wait-ms", type=int, default=1000)
    parser.add_argument("--fixture", help="HTML file whose markup goes into <body> before the scripts")
    parser.add_argument("scripts", nargs="+")
    args = parser.parse_args()
    fixture_html = ""
    if args.fixture:
        with open(args.fixture, encoding="utf-8") as fixture:
            fixture_html = fixture.read()
    with open(args.out, "w", encoding="utf-8") as out:
        out.write(build_page(args.scripts, args.init, args.wait_ms, fixture_html))


if __name__ == "__main__":
    main()
