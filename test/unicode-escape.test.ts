// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Objectionary.com
// SPDX-License-Identifier: MIT

import { getParserErrors } from "../src/parser";

describe("unicode escape", () => {
    test.each([
        "\\u001b",
        "\\u001B",
        "\\uabcd",
        "\\uABCD",
        "\\uAbCd",
        "\\t\\n\\r\\u0007\\u001b\\f"
    ])("accepts %s in a string", escape => {
        expect(getParserErrors(`[] > app\n  "${escape}" > s\n`)).toEqual([]);
    });
    test("accepts a lowercase escape in a text block", () => {
        expect(getParserErrors('[] > app\n  """\n  \\u00e9\n  """ > t\n')).toEqual([]);
    });
    test.each([
        "\\uu0041",
        "\\u00g1",
        "\\u12",
        "\\u"
    ])("rejects %s in a string", escape => {
        expect(getParserErrors(`[] > app\n  "${escape}" > s\n`)).not.toEqual([]);
    });
});
