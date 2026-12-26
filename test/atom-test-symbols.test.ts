// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Objectionary.com
// SPDX-License-Identifier: MIT

import { EoDocumentSymbol } from "../src/eoDocumentSymbol";
import { getParserErrors } from "../src/parser";
import { Processor } from "../src/processor";

describe("Document symbols for atom tests", () => {
    test.each(["", " ?"])("includes a named test for a declaration with suffix %p", suffix => {
        const text = `# test.\n[] > app${suffix}\n  42 +> example\n`;
        expect(getParserErrors(text)).toEqual([]);
        const visitor = new EoDocumentSymbol();
        new Processor(text).parser.program().accept(visitor);
        expect(visitor.symbol()[0].children?.map(child => child.name)).toEqual(["example"]);
    });

    test("preserves horizontal, vertical and nested test bindings under an atom", () => {
        const text = "# test.\n[] > app ?\n  foo 42 +> horizontal\n  foo +> vertical\n    42\n  [] +> nested\n    43 > inner\n";
        expect(getParserErrors(text)).toEqual([]);
        const visitor = new EoDocumentSymbol();
        new Processor(text).parser.program().accept(visitor);
        const children = visitor.symbol()[0].children!;
        expect(children.map(child => child.name)).toEqual(["horizontal", "vertical", "nested"]);
        expect(children[2].children?.map(child => child.name)).toEqual(["inner"]);
    });
});

describe("Atom test declaration names", () => {
    test.each([
        ["42 +> @", "@"],
        ["[] +> @\n    43 > inner", "@"],
        ["42 > [x] +> compact", "compact"]
    ])("extracts the actual test name from %s", (line, expected) => {
        const text = `# test.\n[] > app ?\n  ${line}\n`;
        expect(getParserErrors(text)).toEqual([]);
        const visitor = new EoDocumentSymbol();
        new Processor(text).parser.program().accept(visitor);
        expect(visitor.symbol()[0].children![0].name).toBe(expected);
    });
});

describe("Incomplete atom test declarations", () => {
    test.each(["42", "[]"])("does not throw when editing a test starting with %s", prefix => {
        const text = `# test.\n[] > app ?\n  ${prefix} +> \n`;
        const processor = new Processor(text);
        processor.parser.removeErrorListeners();
        const visitor = new EoDocumentSymbol();
        expect(() => processor.parser.program().accept(visitor)).not.toThrow();
        expect(visitor.symbol()[0].children).toEqual([
            expect.objectContaining({name: "anonymous"})
        ]);
    });
});
