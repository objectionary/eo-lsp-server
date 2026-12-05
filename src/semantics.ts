// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Objectionary.com
// SPDX-License-Identifier: MIT

import {
    SemanticTokensBuilder,
    SemanticTokensLegend,
    SemanticTokensClientCapabilities
} from "vscode-languageserver";
import { TextDocument } from "vscode-languageserver-textdocument";
import { antlrTypeNumToString, tokenize, getTokenTypes } from "./parser";

/**
 * Token type that contains information about the position of the token
 * and its semantic type and modifier
 */
export type VSCodeToken = {
    line: number
    start: number
    length: number
    tokenType: number
    tokenModifier: number
}

/**
 * Semantic tokens builder that gives every result its own id.
 * The base builder takes the id from Date.now(), so a full result
 * and a delta built within the same millisecond would share one.
 */
export class SequencedTokensBuilder extends SemanticTokensBuilder {

    /**
     * The last id given to a result by any builder
     */
    private static last = 0;

    /**
     * The id of the result this builder is going to produce
     */
    private current = ++SequencedTokensBuilder.last;

    /**
     * Returns the id of the result this builder is going to produce
     * @returns - The result id
     */
    get id(): string {
        return this.current.toString();
    }

    /**
     * Remembers the previous result, if its id matches, and starts
     * a new result with a fresh id
     * @param id - Result id reported by the client
     * @returns {void}
     */
    previousResult(id: string) {
        super.previousResult(id);
        this.current = ++SequencedTokensBuilder.last;
    }
}

/**
 * Responsible for dealing with semantic highlighting operations
 */
export class SemanticTokensProvider {

    /**
     * The VSCode tokens types used in the EO semantic highlighting
     */
    legend: SemanticTokensLegend;

    /**
     * Keep a separate semantic token builder per file
     * Each builder keeps track of the semantic tokens in a file
     */
    tokenBuilders: Map<string, SemanticTokensBuilder> = new Map();

    /**
     * A map from EO's g4 grammar token types into
     * token types supported by VS Code
     */
    tokenTypeMap: Map<string, string> = new Map();

    /**
     * Sets the map from EO token to VSCode token types and initializes
     * the semantic legend of Semantic Highlighter
     * @param capability - Capabilities of the semantic tokens client, or
     * undefined when the client advertises no semantic token support
     */
    constructor(capability?: SemanticTokensClientCapabilities) {
        this.setMap(); // must run before computing legend!
        this.legend = this.computeLegend(capability);
    }

    /**
     * Initializes the map from EO's g4 grammar token types into
     * token types supported by VS Code. This operation defines
     * how each token will look like in the highlighted document
     * @returns {void}
     */
    setMap() {
        this.tokenTypeMap.set("COMMENTARY", "comment");
        this.tokenTypeMap.set("META", "macro");
        this.tokenTypeMap.set("ROOT", "keyword");
        this.tokenTypeMap.set("TERM", "keyword");
        this.tokenTypeMap.set("IDENTITY", "keyword");
        this.tokenTypeMap.set("STAR", "operator");
        this.tokenTypeMap.set("CONST", "keyword");
        this.tokenTypeMap.set("COLON", "operator");
        this.tokenTypeMap.set("ARROW", "method");
        this.tokenTypeMap.set("XI", "method");
        this.tokenTypeMap.set("PLUS", "operator");
        this.tokenTypeMap.set("MINUS", "operator");
        this.tokenTypeMap.set("QUESTION", "operator");
        this.tokenTypeMap.set("PHI", "method");
        this.tokenTypeMap.set("RHO", "method");
        this.tokenTypeMap.set("HASH", "keyword");
        this.tokenTypeMap.set("BYTES", "number");
        this.tokenTypeMap.set("STRING", "string");
        this.tokenTypeMap.set("INT", "number");
        this.tokenTypeMap.set("FLOAT", "number");
        this.tokenTypeMap.set("HEX", "number");
        this.tokenTypeMap.set("NAME", "variable");
        this.tokenTypeMap.set("TEXT", "string");
    }

    /**
     * For every token in EO's grammar, checks if it is mapped to VSCode token types
     * and, if so, add that token type to the Semantic Tokens Legend of the grammar.
     * @param capability - Capabilities of the semantic highlighting feature, or
     * undefined when the client advertises no semantic token support
     * @returns - Semantic Tokens Legend for the grammar
     */
    computeLegend(capability?: SemanticTokensClientCapabilities): SemanticTokensLegend {
        const clientTokenTypes = new Set<string>(capability?.tokenTypes);
        const tokenTypes: string[] = [];
        getTokenTypes().forEach(el => {
            const type = this.tokenTypeMap.get(el) || "";
            if (clientTokenTypes.has(type) && !tokenTypes.includes(type)) {
                tokenTypes.push(type);
            }
        });
        return { tokenTypes, tokenModifiers: [] };
    }

    /**
     * Obtains the semantic tokens for a given text document.
     *
     * Firstly, the document is tokenized through the EO parser. Secondly,
     * each token receives a VSCode token type depending on which grammar token
     * it is. If no VSCode token is a match, then its token code is set to -1.
     * @param document - Text Document to be semantically tokenized
     * @returns - Array of VSCode tokens present in the document
     */
    tokenize(document: TextDocument): VSCodeToken[] {
        const tokens: VSCodeToken[] = [];
        const source = document.getText();
        const antlrTokens = tokenize(source);
        // ANTLR indexes code points; LSP positions are UTF-16 code units.
        const offsets = [0];
        for (const character of source) {
            offsets.push(offsets[offsets.length - 1] + character.length);
        }
        antlrTokens.forEach(tk => {
            const vscodeTokenType = this.tokenTypeMap.get(antlrTypeNumToString(tk.type));
            const legend = vscodeTokenType ? this.legend.tokenTypes.indexOf(vscodeTokenType) : -1;
            if (legend === -1) {
                return;
            }
            const start = document.positionAt(offsets[tk.start]);
            const text = source.slice(offsets[tk.start], offsets[tk.stop + 1]);
            text.split(/\r\n|[\r\n]/u).forEach((part, index) => {
                if (part.length > 0) {
                    tokens.push({
                        line: start.line + index,
                        start: index === 0 ? start.character : 0,
                        length: part.length,
                        tokenType: legend,
                        tokenModifier: 0
                    });
                }
            });
        });
        return tokens;
    }

    /**
     * Creates a new Semantic Tokens Builder for the given document if it does not
     * already have one, and caches it.
     * @param document - Text document for which to create the new Semantic Tokens Builder
     * @returns - The Semantic Tokens Builder for the given document
     */
    getTokenBuilder(document: TextDocument): SemanticTokensBuilder {
        let result = this.tokenBuilders.get(document.uri);
        if (!result) {
            result = new SequencedTokensBuilder();
            this.tokenBuilders.set(document.uri, result);
        }
        return result;
    }

    /**
     * Deletes the cached semantic token builder for the given document URI.
     * @param uri - Text document URI whose cached builder should be removed
     * @returns {void}
     */
    deleteTokenBuilder(uri: string) {
        this.tokenBuilders.delete(uri);
    }

    /**
     * Pushes into a SemanticTokensBuilder the semantic tokens obtained from a text document
     * @param builder - SemanticTokensBuilder to be populated with the semantic tokens of the
     *                  given document
     * @param document - TextDocument to be semantically highlighted
     * @returns {void}
     */
    populateBuilder(builder: SemanticTokensBuilder, document: TextDocument) {
        this.tokenize(document).forEach(token => {
            builder.push(
                token.line,
                token.start,
                token.length,
                token.tokenType,
                token.tokenModifier
            );
        });
    }

    /**
     * Returns a SemanticTokensBuilder for a new text document
     * @param document - TextDocument to be semantically highlighted
     * @returns - SemanticTokensBuilder containing the semantic
     *            token of the given document
     */
    provideSemanticTokens(document: TextDocument) {
        const builder = this.getTokenBuilder(document);
        builder.previousResult("nonexistent id"); // clear the builder
        this.populateBuilder(builder, document);
        return builder.build();
    }

    /**
     * Returns semantic token edits relative to the client's previous result,
     * or the full token set when the previous result id is unknown or stale.
     * @param document - TextDocument to be semantically highlighted
     * @param previousResultId - Result id reported by the client in the delta request
     * @returns Semantic token edits or a full semantic tokens result
     */
    provideDeltas(document: TextDocument, previousResultId: string) {
        if (!this.tokenBuilders.has(document.uri)) {
            return this.provideSemanticTokens(document);
        }
        const builder = this.getTokenBuilder(document);
        builder.previousResult(previousResultId);
        this.populateBuilder(builder, document);
        return builder.buildEdits();
    }
}
