// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Objectionary.com
// SPDX-License-Identifier: MIT

import { diagnostics } from "../src/diagnostics";
import { EoDocumentSymbol } from "../src/eoDocumentSymbol";
import { getParserErrors } from "../src/parser";
import { Processor } from "../src/processor";

describe("UTF-16 columns in the editor", () => {
    test.each(["A", "é", "😀", "😀😀"])("places both ANTLR diagnostics after %s", value => {
        const line = `  "${value}" > s %`;
        const errors = getParserErrors(`[] > app\r\n${line}\r\n`);
        const reported = diagnostics(errors, 10, "test");
        const percent = line.indexOf("%");
        expect(reported.find(d => d.message.includes("token recognition"))?.range).toEqual({
            start: { line: 1, character: percent },
            end: { line: 1, character: percent + 1 }
        });
        expect(reported.find(d => d.message.includes("no viable alternative"))?.range.start)
            .toEqual({ line: 1, character: percent - 1 });
    });

    test.each(["A", "é", "😀", "😀😀"])("ends both document symbols after %s", value => {
        const line = `  "${value}" > thing`;
        const visitor = new EoDocumentSymbol();
        new Processor(`[] > app\n${line}\n`).parser.program().accept(visitor);
        const top = visitor.symbol()[0];
        for (const symbol of [top, top.children![0]]) {
            expect(symbol.range.end).toEqual({ line: 1, character: line.length });
            expect(symbol.selectionRange.end).toEqual(symbol.range.end);
        }
    });

    test.each(['  | "😀"', '  | "😀" >>', '  | "😀😀" > @'])("counts each code unit once in %s", line => {
        const text = `[] > app\r\n  [x] > foo\r\n    x > @\r\n${line}\r\n`;
        expect(getParserErrors(text)).toEqual([]);
        const visitor = new EoDocumentSymbol();
        new Processor(text).parser.program().accept(visitor);
        expect(visitor.symbol()[0].children![1].range).toEqual({
            start: { line: 3, character: 2 },
            end: { line: 3, character: line.length }
        });
    });

    test("restarts columns on each line, including a final line without a newline", () => {
        const text = '[] > app\r\n  "😀" > a %\r\n  "ok" > b %\r\n  "😀😀" > c %';
        const tokens = getParserErrors(text).filter(error => error.msg.includes("token recognition"));
        expect(tokens.map(error => [error.line, error.column])).toEqual([[2, 11], [3, 11], [4, 13]]);
    });

    test("preserves the native reader's UTF-16 column for trailing whitespace", () => {
        const line = '  "😀😀" > s ';
        const errors = getParserErrors(`[] > app\r\n${line}\r\n`);
        expect(errors).toEqual([expect.objectContaining({ line: 2, column: line.length - 1 })]);
    });
});
