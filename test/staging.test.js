// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Objectionary.com
// SPDX-License-Identifier: MIT

import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

test("stages an overwritten JavaScript file even when its parent directory is unchanged", () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "eo-staging-"));
    try {
        fs.copyFileSync(path.join(__dirname, "..", "Makefile"), path.join(cwd, "Makefile"));
        const output = path.join(cwd, "tsc-compiled", "src");
        const parser = path.join(cwd, "src", "parser");
        fs.mkdirSync(path.join(output, "parser"), { recursive: true });
        fs.mkdirSync(parser, { recursive: true });
        for (const name of ["Eo.tokens", "EoLexer.tokens"]) {
            fs.writeFileSync(path.join(parser, name), "");
        }
        // Exercise the staging recipe with the parser and compiler output already built.
        const stage = () => execFileSync("make", ["-o", "src/parser", "-o", "tsc-compiled", "compiled"], { cwd });
        const source = path.join(output, "server.js");
        const staged = path.join(cwd, "compiled", "server.js");
        fs.writeFileSync(source, "first");
        stage();
        expect(fs.readFileSync(staged, "utf8")).toBe("first");
        fs.writeFileSync(source, "second");
        stage();
        expect(fs.readFileSync(staged, "utf8")).toBe("second");
    } finally {
        fs.rmSync(cwd, { recursive: true });
    }
});
