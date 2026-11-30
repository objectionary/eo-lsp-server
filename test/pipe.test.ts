// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Objectionary.com
// SPDX-License-Identifier: MIT

import { EoDocumentSymbol } from "../src/eoDocumentSymbol";
import { Processor } from "../src/processor";
import { getParserErrors } from "../src/parser";

describe("pipe application", () => {
    test("keeps a named pipe in the document outline", () => {
        const visitor = new EoDocumentSymbol();
        new Processor("[] > app\n  [x] > foo\n    x.plus x > @\n  | 5 > foo5\n")
            .parser.program().accept(visitor);
        expect(visitor.symbol()[0].children?.map(node => node.name)).toEqual(["foo", "foo5"]);
    });
    test.each([
        "[] > app\n  [x] > foo\n    x.plus x > @\n  | 5 > foo5\n",
        "[] > app\n  [a b] >>\n    a.plus b > @\n  | 2 3 > pair\n",
        "[] > app\n  [x] > foo\n    x > @\n  | 1 > a\n  | 2 > b\n",
        "[] > app\n  [x] > foo\n    x > @\n  | 1:x > a\n",
        "[] > app\n  [x] > foo\n    x > @\n  | (bar 1) > a!\n",
        "[] > app\n  [x] > foo\n    x > @\n  | 1 >>\n",
        "[] > app\n  [x] > foo\n    x > @\n  | > a\n    42\n",
        "[] > app\n  [x] > foo\n    x > @\n  |\n    42\n",
        "[] > app\n  bar > @\n    [] > hello\n    | 5\n"
    ])("accepts %s", source => {
        expect(getParserErrors(source)).toEqual([]);
    });
    test.each([
        "[] > app\n  | 5 > n\n",
        "[] > app\n  [x] > foo\n    x > @\n  |5 > n\n",
        "[] > app\n  [x] > foo\n    x > @\n  |  5 > n\n",
        "[] > app\n  [x] > foo\n    x > @\n  | 5 +> n\n",
        "[] > app\n  [x] > foo\n    x > @\n  | > n\n",
        "[] > app\n  bar > @\n    | 5\n"
    ])("rejects %s", source => {
        expect(getParserErrors(source)).not.toEqual([]);
    });
});
