// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Objectionary.com
// SPDX-License-Identifier: MIT

import { Range } from "vscode-languageserver";
import EoParser, {
    BoundContext,
    MasterBodyContext,
    ObjectContext,
    OnameOrTnameContext,
    PipeContext,
    ProgramContext,
    SubMasterContext,
    TboundContext,
    TmasterBodyContext,
    TsubMasterContext
} from "./parser/EoParser";
import { ParserRuleContext, ParseTree, TerminalNode, Token } from "antlr4";

/**
 * Describes an EO node in a common way to work with
 */
export interface EoAstNode {
    type: string;
    name: string;
    range: Range;
    selectionRange: Range;
    children: EoAstNode[];
    text: string;
}

/**
 * Describes a normalized object
 */
export interface EoObject extends EoAstNode {
    type: "object";
}

/**
 * Describes a normalized attribute
 */
export interface EoAttribute extends EoAstNode {
    type: "attribute";
}

/**
 * We create a normalized layer for EO Abstract Syntax Tree,
 * so it hides all of the ANTLR4's complexity inside, by
 * simplifying RuleContext into a simple structure.
 *
 * Basically, we need this to extract the `name` of the symbols.
 */
export class EoAst {
    private nodes: Map<ParseTree, EoAstNode> = new Map();

    /**
     * Normalizes ProgramContext
     *
     * @param ctx RuleContext
     * @returns EoAstNode array.
     * */
    program(ctx: ProgramContext): EoAstNode[] {
        return ctx.object_list().map(object => this.object(object));
    }

    /**
     * Normalizes ObjectContext
     *
     * @param ctx ObjectContext
     * @returns normalized object as a simple structure
     */
    object(ctx: ObjectContext): EoObject {
        if (this.nodes.has(ctx)) {
            return this.nodes.get(ctx) as EoObject;
        }
        const name = EoAst.objectName(ctx);
        const range = EoAst.createRange(ctx);
        const topChildren = this.topChildren(ctx);
        const normalized: EoObject = {
            type: "object",
            name,
            range,
            children: topChildren,
            text: ctx.getText(),
            selectionRange: range
        };
        this.nodes.set(ctx, normalized);
        return normalized;
    }

    /**
     * Normalizes BoundContext, PipeContext or TboundContext
     *
     * @param ctx BoundContext, PipeContext or TboundContext
     * @returns normalized bound as a simple structure
     */
    bound(ctx: BoundContext | PipeContext | TboundContext): EoAttribute {
        if (this.nodes.has(ctx)) {
            return this.nodes.get(ctx) as EoAttribute;
        }
        const name = EoAst.boundName(ctx);
        const range = EoAst.createRange(ctx);
        const normalized: EoAttribute = {
            type: "attribute",
            name,
            range,
            selectionRange: range,
            children: [],
            text: ctx.getText()
        };
        this.nodes.set(ctx, normalized);
        return normalized;
    }

    /**
     * Normalizes MasterBodyContext
     *
     * @param ctx MasterBodyContext or TmasterBodyContext
     * @returns normalized masterbody as a simple structure
     */
    masterBody(ctx: MasterBodyContext | TmasterBodyContext): EoAttribute {
        if (this.nodes.has(ctx)) {
            return this.nodes.get(ctx) as EoAttribute;
        }
        const name = EoAst.masterBodyName(ctx);
        const range = EoAst.createRange(ctx);
        const children = this.topAttributes(ctx);
        const normalized: EoAttribute = {
            type: "attribute",
            name,
            range,
            selectionRange: range,
            children,
            text: ctx.getText()
        };
        this.nodes.set(ctx, normalized);
        return normalized;
    }

    /**
     * Finds the direct children of an ObjectContext using
     * ANTLR methods.
     * @param ctx ObjectContext
     * @returns normalized array of top-level children
     * */
    topChildren(ctx: ObjectContext): EoAstNode[] {
        const children: EoAstNode[] = [];
        const masterBody = ctx.masterBody();
        if (masterBody) {
            const topAttributes = this.topAttributes(masterBody);
            children.push(...topAttributes);
        }
        for (let i = 0; i < ctx.getChildCount(); i++) {
            const child = ctx.getChild(i);
            if (child instanceof SubMasterContext) {
                this.lookNested(child, children);
            }
        }
        return children;
    }

    /**
     * Extracts top-level attributes from MasterBodyContext.
     * @param masterBody MasterBodyContext or TmasterBodyContext.
     * @returns normalized array of top-level attributes.
     */
    private topAttributes(masterBody: MasterBodyContext | TmasterBodyContext): EoAstNode[] {
        const attributes: EoAstNode[] = [];
        const look = (current: ParseTree, depth: number = 0): void => {
            if (current instanceof BoundContext || current instanceof PipeContext || current instanceof TboundContext) {
                attributes.push(this.bound(current));
                return;
            }
            if (current instanceof SubMasterContext || current instanceof TsubMasterContext) {
                this.lookNested(current, attributes);
                return;
            }
            if (current instanceof ParserRuleContext && depth < 10) {
                for (let i = 0; i < current.getChildCount(); i++) {
                    const child = current.getChild(i);
                    if (child) {
                        look(child, depth + 1);
                    }
                }
            }
        };
        look(masterBody);
        return attributes;
    }

    /**
     * Loops through the SubMasterContext and gets only the
     * MasterBodyContext's children.
     * @param subMaster SubMasterContext or TsubMasterContext.
     * @param children EoAstNode[].
     * @returns void.
     * */
    private lookNested(subMaster: SubMasterContext | TsubMasterContext, children: EoAstNode[]): void {
        for (let i = 0; i < subMaster.getChildCount(); i++) {
            const child = subMaster.getChild(i);
            if (child instanceof MasterBodyContext || child instanceof TmasterBodyContext) {
                children.push(this.masterBody(child));
            }
        }
    }

    /**
     * Recursively traverse through the children to find
     * all of the nested nodes.
     * @param node ObjectContext
     * @returns normalized array of nested nodes.
     * */
    hierarchy(node: ObjectContext): EoAstNode[] {
        const children: EoAstNode[] = [];
        const look = (current: ParseTree): void => {
            if (current instanceof MasterBodyContext || current instanceof TmasterBodyContext) {
                children.push(this.masterBody(current));
            } else if (current instanceof BoundContext || current instanceof PipeContext || current instanceof TboundContext) {
                children.push(this.bound(current));
            }
            if (current instanceof ParserRuleContext) {
                for (let i = 0; i < current.getChildCount(); i++) {
                    const child = current.getChild(i);
                    if (child) {
                        look(child);
                    }
                }
            }
        };
        look(node);
        return children;
    }

    /**
     * Object name extractor
     *
     * @param ctx ObjectContext
     * @returns string containing `name`
     */
    private static objectName(ctx: ObjectContext): string {
        const master = ctx.masterBody();
        const bound = ctx.bound();
        return master ? EoAst.masterBodyName(master) : bound ? EoAst.boundName(bound) : "anonymous";
    }

    /**
     * Extracts the binding owned by a bound attribute or a pipe application.
     * @param ctx BoundContext, PipeContext or TboundContext
     * @returns Attribute name
     */
    private static boundName(ctx: BoundContext | PipeContext | TboundContext): string {
        if (ctx instanceof PipeContext) {
            const name = ctx.fname();
            const suffix = name?.oname()?.suffix();
            return (suffix?.NAME() || suffix?.PHI() || name?.aname()?.NAME())?.getText() || "anonymous";
        }
        if (ctx instanceof TboundContext) {
            const application = ctx.tapplication();
            const name = ctx.tname() || application?.tname() || application?.tvapplication()?.tname();
            return (name?.NAME() || name?.PHI())?.getText() || "anonymous";
        }
        const application = ctx.application();
        const name = ctx.onameOrTname() || application?.onameOrTname()
            || application?.vapplication()?.onameOrTname();
        return ctx.compactName()?.NAME()?.getText() || EoAst.bindingName(name);
    }

    /**
     * Extracts the declaration owned by a master body.
     * @param ctx MasterBodyContext or TmasterBodyContext
     * @returns Object name
     */
    private static masterBodyName(ctx: MasterBodyContext | TmasterBodyContext): string {
        const atom = ctx.atom();
        if (atom) {
            return (atom.suffix().NAME() || atom.suffix().PHI())?.getText() || "anonymous";
        }
        if (ctx instanceof TmasterBodyContext) {
            const name = ctx.tname() || ctx.tformation()?.tname();
            return (name?.NAME() || name?.PHI())?.getText() || "anonymous";
        }
        return EoAst.bindingName(ctx.onameOrTname() || ctx.formation()?.onameOrTname());
    }

    /**
     * Reads a declaration token without examining its value or nested declarations.
     * @param ctx Name context
     * @returns Full declared name, or anonymous for an incomplete declaration
     */
    private static bindingName(ctx: OnameOrTnameContext | undefined): string {
        const name = ctx?.oname()?.suffix() || ctx?.tname();
        return (name?.NAME() || name?.PHI() || ctx?.aname()?.NAME())?.getText() || "anonymous";
    }

    /**
     * Create LSP range from parser context
     * @param ctx MasterBodyContext | TmasterBodyContext | BoundContext | PipeContext | TboundContext | ObjectContext
     * @returns Creates a new {@link Range} literal.
     */
    private static createRange(ctx: MasterBodyContext | TmasterBodyContext | BoundContext | PipeContext | TboundContext | ObjectContext): Range {
        const start = ctx.start;
        const stop = EoAst.lastToken(ctx) || ctx.start;
        const lines = (stop.text || "").split("\n");
        const last = lines.length - 1;
        return Range.create(
            start.line - 1,
            EoAst.column(start),
            stop.line - 1 + last,
            (last === 0 ? EoAst.column(stop) : 0) + lines[last].length
        );
    }

    /**
     * ANTLR stores both the absolute start and the column in code points.
     * Measuring the source prefix as a JS string gives its UTF-16 length.
     * @param token First or last token of a symbol
     * @returns UTF-16 column of the token
     */
    private static column(token: Token): number {
        const { start, column } = token;
        const stream = token.getInputStream?.();
        if (!stream || column === 0 || start < column) {
            return column;
        }
        return stream.getText(start - column, start - 1).length;
    }

    /**
     * Finds the last token of a tree that is not a line break or an indentation token.
     * @param tree Parse tree
     * @returns The last source token, or undefined when the tree has none
     */
    private static lastToken(tree: ParseTree): Token | undefined {
        if (tree instanceof TerminalNode) {
            const type = tree.symbol.type;
            const layout = type === EoParser.EOL || type === EoParser.TAB
                || type === EoParser.UNTAB || type === Token.EOF;
            return layout ? undefined : tree.symbol;
        }
        if (tree instanceof ParserRuleContext) {
            for (let i = tree.getChildCount() - 1; i >= 0; i--) {
                const token = EoAst.lastToken(tree.getChild(i));
                if (token) {
                    return token;
                }
            }
        }
        return undefined;
    }
}
