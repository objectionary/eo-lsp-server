// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Objectionary.com
// SPDX-License-Identifier: MIT

import { TextDocument } from "vscode-languageserver-textdocument";
import {
    createConnection,
    DidChangeConfigurationNotification,
    DocumentSymbolParams,
    InitializeParams,
    InitializeResult,
    ProposedFeatures,
    SemanticTokensRegistrationOptions,
    SemanticTokensRegistrationType,
    TextDocuments,
    TextDocumentSyncKind
} from "vscode-languageserver/node";
import { ClientCapabilitiesAnalyzer } from "./capabilities";
import { DefaultSettings, defaultSettings, settings } from "./defaultSettings";
import { diagnostics } from "./diagnostics";
import { EoDocumentSymbol } from "./eoDocumentSymbol";
import { EoVersion } from "./eo-version";
import { getParserErrors } from "./parser";
import { Processor } from "./processor";
import { SemanticTokensProvider } from "./semantics";
import { validateDocument, validateTextDocuments } from "./validation";

/**
 * Connection with the server, using Node's IPC as a transport.
 * Also includes all preview / proposed LSP features.
 */
const connection = createConnection(ProposedFeatures.all);

/**
 * Simple text document manager.
 */
const documents: TextDocuments<TextDocument> = new TextDocuments(TextDocument);

/**
 * Client capabilities manager, to define what is and is not able to do.
 */
let clientCapsAnalyzer: ClientCapabilitiesAnalyzer;

/**
 * Provider of the semantic highlighting capability of the language server.
 */
let provider: SemanticTokensProvider;

/**
 * Defines procedures to be executed on the initialization process
 * of the connection with the client
 */
connection.onInitialize((params: InitializeParams): InitializeResult => {
    clientCapsAnalyzer = new ClientCapabilitiesAnalyzer(params.capabilities);
    provider = new SemanticTokensProvider(params.capabilities.textDocument?.semanticTokens);
    const result: InitializeResult = {
        capabilities: {
            textDocumentSync: TextDocumentSyncKind.Incremental,
            documentSymbolProvider: true
        }
    };
    if (clientCapsAnalyzer.hasTokensSupport && !clientCapsAnalyzer.hasDynamicTokensSupport) {
        result.capabilities.semanticTokensProvider = {
            legend: provider.legend,
            range: false,
            full: { delta: true }
        };
    }
    if (clientCapsAnalyzer.hasWorkspaceFolderSupport) {
        result.capabilities.workspace = {
            workspaceFolders: {
                supported: true
            }
        };
    }
    return result;
});

/**
 * Document symbol handler
 */
connection.onDocumentSymbol((params: DocumentSymbolParams) => {
    const document = documents.get(params.textDocument.uri);
    if (!document) {
        return [];
    }
    const text = document.getText();
    const processor = new Processor(text);
    try {
        const abstractSyntaxTree = processor.parser.program();
        const eoDocumentSymbol = new EoDocumentSymbol();
        abstractSyntaxTree.accept(eoDocumentSymbol);
        const symbols = eoDocumentSymbol.symbol();
        return symbols;
    } catch (error) {
        throw new Error(`Failed to parse the document: ${error}`);
    }
});

/**
 * Defines procedures to be executed once initialization process
 * of the connection with the client has concluded.
 *
 * Registers the following possible capabilities of the client:
 * Configuration, Workspace Folder and Document Semantic Tokens
 */
connection.onInitialized(() => {
    if (clientCapsAnalyzer.hasDynamicConfigurationSupport) {
        connection.client.register(DidChangeConfigurationNotification.type, void 0);
    }
    if (clientCapsAnalyzer.hasWorkspaceFolderSupport) {
        connection.workspace.onDidChangeWorkspaceFolders(_event => {
            connection.console.log("Workspace folder change event received");
        });
    }
    if (clientCapsAnalyzer.hasDynamicTokensSupport) {
        const options: SemanticTokensRegistrationOptions = {
            documentSelector: null,
            legend: provider.legend,
            range: false,
            full: {
                delta: true
            }
        };
        connection.client.register(SemanticTokensRegistrationType.type, options);
    }
});

/**
 * The global settings, used when the `workspace/configuration` request is not supported by the client.
 */
let globalSettings: DefaultSettings = defaultSettings;

/**
 * Cache for the settings of all open documents
 */
const cache: Map<string, Thenable<DefaultSettings>> = new Map();

/**
 * Revision of the configuration used by in-flight document validations.
 */
let configurationRevision = 0;

/**
 * Retrieves the settings for a document
 * @param resource - String for the scheme of the document for which to retrieve its settings
 * @returns - A Promise for the settings of the document requested
 */
function getDocumentSettings(resource: string): Thenable<DefaultSettings> {
    if (!clientCapsAnalyzer.hasConfigurationSupport) {
        return Promise.resolve(globalSettings);
    }
    let result = cache.get(resource);
    if (!result) {
        result = connection.workspace.getConfiguration({
            scopeUri: resource,
            section: "eo"
        }).then(config => settings(config), error => {
            if (cache.get(resource) === result) {
                cache.delete(resource);
            }
            connection.console.error(`Configuration failed for ${resource}: ${error}`);
            return globalSettings;
        });
        cache.set(resource, result);
    }
    return result;
}

/**
 * Performs error checking for the given document through its parsing. Sends to VSCode
 * each problem returned by the parser up until the maximum number of problems defined
 * in the given document's settings.
 * @param document - Document for which to perform the validation procedure
 * @returns {Promise<void>}
 */
async function validateTextDocument(document: TextDocument): Promise<void> {
    const revision = configurationRevision;
    const config = await getDocumentSettings(document.uri);
    if (documents.get(document.uri) !== document) {
        return;
    }
    const text = document.getText();
    const errors = getParserErrors(text);
    const reported = diagnostics(errors, config.limit, EoVersion);
    if (revision === configurationRevision) {
        connection.sendDiagnostics({ uri: document.uri, diagnostics: reported });
    }
}

/**
 * Resets all cached document settings and revalidates all open text
 * documents with there is a change in the configuration of the client.
 */
connection.onDidChangeConfiguration(change => {
    configurationRevision++;
    if (clientCapsAnalyzer.hasConfigurationSupport) {
        cache.clear();
    } else {
        const config = change.settings?.eo;
        globalSettings = settings(config);
    }
    validateTextDocuments(
        documents.all(),
        validateTextDocument,
        message => connection.console.error(message)
    );
});

/**
 * Clears the settings cache for a closed document, once it is closed
 */
documents.onDidClose(e => {
    cache.delete(e.document.uri);
    provider.deleteTokenBuilder(e.document.uri);
    connection.sendDiagnostics({ uri: e.document.uri, diagnostics: [] });
});

/**
 * Performs the validation of a document once it is opened or its content is
 * modified.
 */
documents.onDidChangeContent(change => {
    validateDocument(
        change.document,
        validateTextDocument,
        message => connection.console.error(message)
    );
});

/**
 * Logs if a change in a watched document is detected
 */
connection.onDidChangeWatchedFiles(_change => {
    connection.console.log("We received a file change event");
});

/**
 * Performs semantic highlighting for the document defined in the
 * callback parameter once the document is first opened.
 */
connection.languages.semanticTokens.on(params => {
    const document = documents.get(params.textDocument.uri);
    if (!document) {
        return { data: [] };
    }
    return provider.provideSemanticTokens(document);
});

/**
 * Performs semantic highlighting for the document defined in the
 * callback parameter once the document is changed.
 */
connection.languages.semanticTokens.onDelta(params => {
    const document = documents.get(params.textDocument.uri);
    if (!document) {
        return { data: [] };
    }
    return provider.provideDeltas(document, params.previousResultId);
});

/**
 * Make the text document manager listen on the connection
 * for open, change and close text document events
 */
documents.listen(connection);

/**
 * Listen on the connection
 */
connection.listen();
