// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Objectionary.com
// SPDX-License-Identifier: MIT

const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

test("regenerates the EO version after a Makefile change", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "eo-version-"));
    try {
        const makefile = path.join(dir, "Makefile");
        const version = path.join(dir, "src", "eo-version.ts");
        const original = fs.readFileSync(path.join(__dirname, "..", "Makefile"), "utf8");
        fs.mkdirSync(path.dirname(version));
        fs.writeFileSync(makefile, original.replace(/^VERSION := .*$/m, "VERSION := 1.2.3"));
        execFileSync("make", ["src/eo-version.ts"], { cwd: dir });
        expect(fs.readFileSync(version, "utf8")).toContain('EoVersion = "1.2.3"');
        fs.utimesSync(version, 946684800, 946684800);
        fs.writeFileSync(makefile, original.replace(/^VERSION := .*$/m, "VERSION := 1.2.4"));
        execFileSync("make", ["src/eo-version.ts"], { cwd: dir });
        expect(fs.readFileSync(version, "utf8")).toContain('EoVersion = "1.2.4"');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
