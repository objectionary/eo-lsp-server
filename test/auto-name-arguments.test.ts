// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Objectionary.com
// SPDX-License-Identifier: MIT

import { getParserErrors } from "../src/parser";

describe("auto-named arguments and method chain heads", () => {
    test.each([
        "[] > app\n  f > @\n    x.y >> z\n",
        "[] > app\n  f > @\n    x.y >>\n",
        "[] > app\n  f > @\n    g 1 >> z!\n",
        "[] > app\n  f > @\n    42 >>!\n",
        "[] > app\n  f > @\n    if. >> z\n      a\n      b\n",
        "[] > app\n  f > @\n    g >> z\n      a\n",
        "[] > app\n  f > @\n    \"%d\".printf >>!\n      * x\n",
        "[] > app\n  f > @\n    x.y:a >> z\n",
        "[] > app\n  f > @\n    (g 1):a >>\n",
        "[] > app\n  f > @\n    g:a >> z\n      b\n",
        "[] > app\n  f > @\n    if.:a >>\n      b\n      c\n",
        "[] > app\n  seq * > @\n    if. >> chunk!\n      a\n      b\n",
        "[] > app\n  f >> x\n    a\n  .g > @\n",
        "[] > app\n  x >>\n  .g > @\n",
        "[] > app\n  if. >> r\n    a\n    b\n  .g > @\n"
    ])("accepts %s", source => {
        expect(getParserErrors(source)).toEqual([]);
    });
    test.each([
        "[] > app\n  f > @\n    x.y >>! z\n",
        "[] > app\n  f > @\n    x.y >> 1\n",
        "[] > app\n  f > @\n    x.y +> z\n",
        "[] > app\n  f > @\n    x.y >> z /number\n"
    ])("rejects %s", source => {
        expect(getParserErrors(source)).not.toEqual([]);
    });
});
