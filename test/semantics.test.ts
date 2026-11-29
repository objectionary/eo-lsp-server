// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Objectionary.com
// SPDX-License-Identifier: MIT

import { SemanticTokensProvider } from "../src/semantics";
import { getTokenTypes } from "../src/parser";
import { SemanticTokensBuilder, SemanticTokensClientCapabilities } from "vscode-languageserver/node";
import { TextDocument } from "vscode-languageserver-textdocument";

describe("Semantics module", () => {
    let provider: SemanticTokensProvider;
    let clientCapabilities: SemanticTokensClientCapabilities;
    beforeEach(() => {
        clientCapabilities = {
            dynamicRegistration: true,
            tokenTypes: [
                "namespace", "type",
                "class", "enum",
                "interface", "struct",
                "typeParameter", "parameter",
                "variable", "property",
                "enumMember", "event",
                "function", "method",
                "macro", "keyword",
                "modifier", "comment",
                "string", "number",
                "regexp", "operator"
            ],
            tokenModifiers: [
                "declaration",
                "definition",
                "readonly",
                "static",
                "deprecated",
                "abstract",
                "async",
                "modification",
                "documentation",
                "defaultLibrary"
            ],
            formats: [],
            requests: { range: true, full: { delta: true } },
            multilineTokenSupport: false,
            overlappingTokenSupport: false
        };
        provider = new SemanticTokensProvider(clientCapabilities);
    });

    test("maps only token names in the current grammar", () => {
        for (const token of provider.tokenTypeMap.keys()) {
            expect(getTokenTypes()).toContain(token);
        }
    });

    test("highlights the decoration attribute as a method", () => {
        const document = TextDocument.create("phi.eo", "eo", 0, "# test.\n[] > test\n  42 > @\n");
        expect(provider.tokenize(document)).toContainEqual({
            line: 2,
            start: 7,
            length: 1,
            tokenType: provider.legend.tokenTypes.indexOf("method"),
            tokenModifier: 0
        });
    });

    test("Compute Legend holds each VSCode token type once", () => {
        const types = provider.computeLegend(clientCapabilities).tokenTypes;
        expect(types.slice().sort()).toEqual(["comment", "keyword", "macro", "method", "number", "operator", "string", "variable"]);
    });

    test.each(["\n", "\r\n"])("splits a text token on %p without highlighting line breaks", newline => {
        const source = ['  """', "😀", "", '  """ > after', ""].join(newline);
        const document = TextDocument.create("block.eo", "eo", 0, source);
        const tokens = provider.tokenize(document);
        const string = provider.legend.tokenTypes.indexOf("string");
        expect(tokens.filter(token => token.tokenType === string).map(token => [
            token.line, token.start, token.length
        ])).toEqual([[0, 2, 3], [1, 0, 2], [3, 0, 5]]);
        expect(tokens).toContainEqual(expect.objectContaining({ line: 3, start: 8, length: 5 }));
    });

    test("splits byte continuations and measures following columns in UTF-16", () => {
        const source = 'AA-BB-\n  CC-DD\n"😀" > tail\n';
        const tokens = provider.tokenize(TextDocument.create("bytes.eo", "eo", 0, source));
        const number = provider.legend.tokenTypes.indexOf("number");
        expect(tokens.filter(token => token.tokenType === number).map(token => [
            token.line, token.start, token.length
        ])).toEqual([[0, 0, 6], [1, 0, 7]]);
        expect(tokens).toContainEqual(expect.objectContaining({ line: 2, start: 7, length: 4 }));
    });

    test("Tokenize returns all semantic tokens", () => {
        const textDocument = TextDocument.create("foo.eo", "eo", 0, "# test.\n[] > test\n");
        const actualTokens = provider.tokenize(textDocument);
        expect(actualTokens.length).toBe(3);
    });

    test("we expect to get uri from tokenBuilders Map by executing getTokenBuilder method", () => {
        const document = TextDocument.create("this/is/the/uri", "eo", 0, "# test.\n[] > test\n");
        provider.getTokenBuilder(document);
        expect(provider.tokenBuilders.has("this/is/the/uri")).toBeTruthy();
    });

    test("we expect populateBuilder calls tokenize method and correctly populate the builder with fields", () => {
        const document = TextDocument.create("foo.eo", "eo", 0, "# test.\n[] > test\n");
        const builder = new SemanticTokensBuilder();
        const builderSpy = jest.spyOn(builder, "push");
        const tokenizeSpy = jest.spyOn(provider, "tokenize");
        provider.populateBuilder(builder, document);
        expect(tokenizeSpy).toHaveBeenCalledWith(document);
        expect(builderSpy).toHaveBeenCalledTimes(3);
        expect(builderSpy).toHaveBeenNthCalledWith(1, 0, 0, 7, 0, 0);
        expect(builderSpy).toHaveBeenNthCalledWith(2, 1, 3, 1, 4, 0);
        expect(builderSpy).toHaveBeenNthCalledWith(3, 1, 5, 4, provider.legend.tokenTypes.indexOf("variable"), 0);
        tokenizeSpy.mockRestore();
        builderSpy.mockRestore();
    });

    test("we expect provideSemanticTokens to clear the builder, populateBuilder call,return build() call", () => {
        const document = TextDocument.create("foo.eo", "eo", 0, "# test.\n[] > test\n");
        const builder = provider.getTokenBuilder(document);
        const buildCallSpy = jest.spyOn(builder, "build");
        const populateBuilderSpy = jest.spyOn(provider, "populateBuilder");
        const builderSpy = jest.spyOn(builder, "previousResult");
        provider.provideSemanticTokens(document);
        expect(builderSpy).toHaveBeenCalledWith("nonexistent id");
        expect(populateBuilderSpy).toHaveBeenCalledWith(builder, document);
        expect(buildCallSpy).toHaveBeenCalled();
        buildCallSpy.mockRestore();
        populateBuilderSpy.mockRestore();
        builderSpy.mockRestore();
    });

    test("we expect provideDeltas to forward previousResultId, populateBuilder call, and return buildEdits() call", () => {
        const document = TextDocument.create("test.eo", "eo", 0, "# test.\n[] > eo\n");
        const builder = provider.getTokenBuilder(document);
        const previous = builder.id;
        const builderSpy = jest.spyOn(builder, "previousResult");
        const populateBuilderSpy = jest.spyOn(provider, "populateBuilder");
        const buildCallSpy = jest.spyOn(builder, "buildEdits");
        provider.provideDeltas(document, previous);
        expect(builderSpy).toHaveBeenCalledWith(previous);
        expect(populateBuilderSpy).toHaveBeenCalledWith(builder, document);
        expect(buildCallSpy).toHaveBeenCalled();
        buildCallSpy.mockRestore();
        populateBuilderSpy.mockRestore();
        builderSpy.mockRestore();
    });

    test("does not throw when the client advertises no semantic token capability", () => {
        expect(() => new SemanticTokensProvider(undefined)).not.toThrow();
    });

    test("builds an empty legend when the client advertises no semantic token capability", () => {
        expect(new SemanticTokensProvider(undefined).legend.tokenTypes).toStrictEqual([]);
    });

    test("does not throw when constructed without any capability argument", () => {
        expect(() => new SemanticTokensProvider()).not.toThrow();
    });

    test("builds an empty legend when the capability omits its token types", () => {
        const bare = {} as SemanticTokensClientCapabilities;
        expect(new SemanticTokensProvider(bare).legend.tokenTypes).toStrictEqual([]);
    });

    test("computeLegend returns an empty legend for a missing capability", () => {
        expect(provider.computeLegend(undefined).tokenTypes).toStrictEqual([]);
    });

    test("produces no semantic tokens for a document when the client advertises no capability", () => {
        const bare = new SemanticTokensProvider(undefined);
        const document = TextDocument.create("foo.eo", "eo", 0, "# test.\n[] > test\n");
        expect(bare.tokenize(document)).toStrictEqual([]);
    });
});
