// MCP Prolog Server with Session Management using trealla and Express
import express from 'express';
import { Prolog } from 'trealla';

const app = express();
export { app }; // Export app for testing
const PORT = process.env.PORT || 3000;

app.use(express.json()); // Middleware to parse JSON bodies

// Default options for Trealla Prolog instances
const options = {
    libraryPath: "node_modules/trealla/lib", // Path for 'trealla' package
    // quiet: true, // Optionally suppress Trealla's own stdout/stderr
};

const activeSessions = new Map(); // sessionId -> PrologInstance

// Helper function to get or create a Prolog instance for a session
async function getPrologInstance(sessionId) {
    if (!activeSessions.has(sessionId)) {
        try {
            const newPlInstance = new Prolog(options);
            activeSessions.set(sessionId, newPlInstance);
            console.log(`New session created and Prolog instance initialized for: ${sessionId}`);
            return newPlInstance;
        } catch (initError) {
            console.error(`Error initializing Prolog for session ${sessionId}:`, initError);
            throw new Error(`Failed to initialize Prolog session: ${initError.message}`);
        }
    }
    return activeSessions.get(sessionId);
}

// --- Prolog Interaction Endpoints (Session-based) ---

// Endpoint to add a clause (assert)
app.post('/session/:sessionId/prolog/assert', async (req, res) => {
    const { sessionId } = req.params;
    const { clause } = req.body; // Expect 'clause' which contains the clause to assert

    if (!clause) {
        return res.status(400).json({ success: false, message: 'A Prolog clause to assert is required in the request body as { clause: "your_clause_here." }.' });
    }

    try {
        const plInstance = await getPrologInstance(sessionId);

        const originalClauseForMessage = clause.trim(); // For user-facing messages
        let clauseWithPeriod = clause.trim();
        if (!clauseWithPeriod.endsWith('.')) {
            clauseWithPeriod += '.';
        }

        let success = false;
        let prologError = null;

        if (clauseWithPeriod.startsWith(":-")) {
            // Handle as a directive using consultText
            console.log(`[Assert Debug] Directive detected: "${clauseWithPeriod}". Attempting consultText.`);
            try {
                // Assuming consultText is async and resolves on success or throws/rejects on error.
                // The exact return/error behavior of consultText for the 'trealla' package is being probed here.
                await plInstance.consultText(clauseWithPeriod);
                success = true; // If consultText completes without error, assume success.
                console.log(`[Assert Debug] consultText succeeded for directive: "${clauseWithPeriod}"`);
            } catch (e) {
                console.error(`Session ${sessionId}: Error during consultText for directive "${clauseWithPeriod}":`, e);
                prologError = { message: `Failed to process directive via consultText: ${e.message}`, details: e.toString() };
                if (e.message && typeof e.message === 'string' && e.message.toLowerCase().includes("is not a function")) {
                    console.warn("[Assert Critical] plInstance.consultText does not exist. Directives cannot be processed this way.");
                    // Let the error be reported as is, client will get 400.
                }
            }
        } else {
            // Handle as a fact/rule using assertz with query
            let clauseTerm = clauseWithPeriod;
            if (clauseTerm.endsWith('.')) {
                clauseTerm = clauseTerm.slice(0, -1);
            }
            const queryStringForProlog = `assertz((${clauseTerm})).`;
            console.log(`[Assert Debug] Fact/rule: "${clauseWithPeriod}", Query sent to Prolog: "${queryStringForProlog}"`);

            for await (const answer of plInstance.query(queryStringForProlog)) {
                if (answer.status === 'success') {
                    success = true;
                    break;
                } else if (answer.status === 'error') {
                    prologError = answer.error;
                    console.error(`Session ${sessionId}: Prolog error during assert (query): ${JSON.stringify(prologError)} for query: ${queryStringForProlog}`);
                    break;
                } else if (answer.status === 'failure') {
                    prologError = { message: `Assertion failed or was rejected by Prolog for: ${queryStringForProlog}` };
                    console.warn(`Session ${sessionId}: Prolog assertion failure (query) for: ${queryStringForProlog}`);
                    break;
                }
            }
        }

        if (success && !prologError) {
            console.log(`Session ${sessionId}: Asserted: ${originalClauseForMessage}`);
            res.json({ success: true, message: `Clause asserted: ${originalClauseForMessage}` });
        } else {
            const errorToSend = prologError || { message: 'Unknown error during assert.'};
            res.status(400).json({ success: false, message: 'Prolog error during assert.', error: errorToSend });
        }
    } catch (error) {
        console.error(`Session ${sessionId}: Server exception during assert: ${error} for original clause: ${clause.trim()}`);
        res.status(500).json({ success: false, message: 'Server exception during assert.', error: error.toString(), details: error.message });
    }
});

// Endpoint to make a query
app.post('/session/:sessionId/prolog/query', async (req, res) => {
    const { sessionId } = req.params;
    const { query } = req.body;

    if (!query) {
        return res.status(400).json({ error: 'Query is required' });
    }

    try {
        const plInstance = await getPrologInstance(sessionId);
        const queryToRun = query.trim().endsWith('.') ? query.trim() : query.trim() + '.';
        const answers = [];
        console.log(`Session ${sessionId}: Executing query: ${queryToRun} (original: '${query}')`);

        for await (const rawAnswer of plInstance.query(queryToRun)) {
            console.log(`Session ${sessionId}: Raw query answer from trealla: ${JSON.stringify(rawAnswer)}`);

            if (rawAnswer.status === 'failure') {
                console.log(`Session ${sessionId}: Query returned status: failure. Indicating no (more) solutions.`);
                // If answers is empty at this point, it means the query had no solutions from the start.
                // If answers has items, it means previous choice points yielded solutions, and this is the end.
                break; // Stop processing further answers
            }

            if (rawAnswer.status === 'success') {
                if (rawAnswer.answer && Object.keys(rawAnswer.answer).length > 0) {
                    // Successful query with actual variable bindings
                    const solution = {};
                    for (const varName in rawAnswer.answer) {
                        if (Object.hasOwnProperty.call(rawAnswer.answer, varName)) {
                            const term = rawAnswer.answer[varName];
                            let processedValue = term && typeof term.toJS === 'function' ? term.toJS() : term;
                            if (typeof processedValue === 'object' && processedValue !== null &&
                                processedValue.hasOwnProperty('functor') &&
                                Array.isArray(processedValue.args) && processedValue.args.length === 0) {
                                processedValue = processedValue.functor; // Atom
                            }
                            solution[varName] = processedValue;
                        }
                    }
                    answers.push(solution);
                    console.log(`Session ${sessionId}: Query successful with bindings: ${JSON.stringify(solution)}`);
                } else if (rawAnswer.answer && Object.keys(rawAnswer.answer).length === 0) {
                    // Successful query, but rawAnswer.answer is an empty object {}.
                    // This means 'true' for a ground query, or 'no solutions' for a query with variables.
                    const originalQueryWithoutDot = query.trim().endsWith('.') ? query.trim().slice(0, -1) : query.trim();
                    const probablyVariableQuery = /[A-Z]/.test(originalQueryWithoutDot);

                    if (probablyVariableQuery) {
                        console.log(`Session ${sessionId}: Query successful with empty answer, but original query '${originalQueryWithoutDot}' looks like a variable query. Interpreting as NO (more) SOLUTIONS.`);
                        // Do not add to answers. If this is the only result, 'answers' will remain [].
                    } else {
                        console.log(`Session ${sessionId}: Query successful with empty answer, original query '${originalQueryWithoutDot}' looks ground. Interpreting as TRUE.`);
                        answers.push({}); // Ground query was true
                    }
                } else {
                    // status: 'success' but 'rawAnswer.answer' is missing or not an object. This is unexpected.
                    console.log(`Session ${sessionId}: Query status success, but unexpected rawAnswer.answer structure: ${JSON.stringify(rawAnswer.answer)}`);
                }
            } else if (Object.keys(rawAnswer).length === 0 && typeof rawAnswer.status === 'undefined') {
                // Handles the case where trealla-js returns just {} for a successful ground query.
                console.log(`Session ${sessionId}: Query successful (empty object response from trealla), treated as ground success.`);
                answers.push({});
            } else {
                // Any other status or unexpected structure from trealla.
                console.log(`Session ${sessionId}: Query returned an unexpected answer structure or status: ${JSON.stringify(rawAnswer)}. No solutions added.`);
                break; // Stop processing
            }
        }
        console.log(`Session ${sessionId}: Query processing finished for: ${queryToRun}. Final answers: ${JSON.stringify(answers)}`);
        res.json({ success: true, answers });
    } catch (error) {
        console.error(`Session ${sessionId}: Error executing query:`, error);
        if (error.message.startsWith('Failed to initialize Prolog session')) {
            return res.status(503).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to execute query', details: error.message });
    }
});

// Endpoint to get a listing of all clauses
app.get('/session/:sessionId/prolog/listing', async (req, res) => {
    const { sessionId } = req.params;

    try {
        const plInstance = await getPrologInstance(sessionId);
        let listingText = '';
        const queryResult = await plInstance.query('listing.').next();

        if (queryResult && !queryResult.done && queryResult.value) {
            const answer = queryResult.value;
            if (answer.stdout) {
                const fullListing = answer.stdout;
                const lines = fullListing.split('\n');
                const userClauses = [];
                let currentClauseLines = [];
                let isCurrentClauseSystem = false;

                for (const line of lines) {
                    if (line.trim() === '') {
                        if (currentClauseLines.length > 0) { currentClauseLines.push(line); }
                        continue;
                    }
                    const isNewClauseStart = (!line.startsWith(' ') && !line.startsWith('\t'));
                    if (isNewClauseStart) {
                        if (currentClauseLines.length > 0 && !isCurrentClauseSystem) {
                            userClauses.push(...currentClauseLines);
                        }
                        currentClauseLines = [line];
                        isCurrentClauseSystem = false;
                    } else {
                        if (currentClauseLines.length === 0) {
                            currentClauseLines.push(line);
                        } else {
                            currentClauseLines.push(line);
                        }
                    }
                    if (line.includes('wasm_generic:host_rpc')) {
                        isCurrentClauseSystem = true;
                    }
                }
                if (currentClauseLines.length > 0 && !isCurrentClauseSystem) {
                    userClauses.push(...currentClauseLines);
                }
                listingText = userClauses.filter(l => l.trim() !== '' || userClauses.length === 1 && l === '').join('\n');
            }
        }
        console.log(`Session ${sessionId}: Listing retrieved.`);
        if (listingText) {
            res.json({ success: true, listing: listingText.trim() });
        } else {
            res.json({ success: true, listing: '', message: "No user-defined clauses found or 'listing.' produced no relevant output." });
        }
    } catch (error) {
        console.error(`Session ${sessionId}: Error getting listing:`, error);
        if (error.message.startsWith('Failed to initialize Prolog session')) {
            return res.status(503).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to get listing', details: error.message });
    }
});

// Endpoint to retract a clause
app.post('/session/:sessionId/prolog/retract', async (req, res) => {
    const { sessionId } = req.params;
    const { clause } = req.body;

    if (!clause) {
        return res.status(400).json({ error: 'Clause (Prolog term string) for retract is required' });
    }

    try {
        const plInstance = await getPrologInstance(sessionId);
        let clauseForProlog = clause.trim();
        if (clauseForProlog.endsWith('.')) {
            clauseForProlog = clauseForProlog.slice(0, -1);
        }
        console.log(`[Retract Debug] Original clause from request: '${clause}', Processed clauseForProlog: '${clauseForProlog}'`);
        const prologQuery = `retract(${clauseForProlog}).`;
        console.log(`[Retract Debug] Constructed Prolog Query for retract: ${prologQuery}`);
        let actualRetractQueryAnswer = null;
        for await (const retractAnswer of plInstance.query(prologQuery)) {
            console.log(`[Retract Debug - Retract Query Iteration] retractAnswer:`, JSON.stringify(retractAnswer, null, 2));
            actualRetractQueryAnswer = retractAnswer; // Capture the first (and should be only) answer
            break; 
        }
        console.log(`[Retract Debug - After Retract Query Loop] Last retractAnswer: ${JSON.stringify(actualRetractQueryAnswer, null, 2)}`);

        // Case 1: Retract query encountered a Prolog error
        if (actualRetractQueryAnswer && actualRetractQueryAnswer.status === "error") {
            const errorDetails = JSON.stringify(actualRetractQueryAnswer.error);
            console.error(`Session ${sessionId}: Retract query for '${clauseForProlog}' resulted in a Prolog error: ${errorDetails}`);
            return res.status(500).json({ success: false, message: `Prolog error during retract: ${errorDetails}`, error: actualRetractQueryAnswer.error });
        }

        // Case 2: Retract query failed to find a matching clause
        if (actualRetractQueryAnswer && actualRetractQueryAnswer.status === "failure") {
            console.log(`Session ${sessionId}: Retract query for '${clauseForProlog}' found no matching clause (status: failure).`);
            return res.json({ success: false, message: `No matching clause found for retract: ${clauseForProlog}` });
        }

        // Case 3: Retract query indicated success.
        // For a successful ground retract, trealla-js yields { status: "success", answer: {} }.
        const retractQueryTrulySucceeded = actualRetractQueryAnswer && 
                                           actualRetractQueryAnswer.status === "success" && 
                                           typeof actualRetractQueryAnswer.answer === 'object' && 
                                           Object.keys(actualRetractQueryAnswer.answer).length === 0;

        if (retractQueryTrulySucceeded) {
            console.log(`Session ${sessionId}: Initial retract query for '${clauseForProlog}' truly succeeded (yielded {}).`);
            // DIAGNOSTIC: Immediately query for the fact again to check visibility
            let stillExists = false;
            let actualInternalCheckAnswer = null;
            try {
                const checkQuery = `${clauseForProlog}.`; 
                console.log(`[Retract Debug - Internal Check] Querying for: ${checkQuery}`);
                for await (const internalCheckAnswer of plInstance.query(checkQuery)) {
                    console.log(`[Retract Debug - Internal Check Iteration] internalCheckAnswer:`, JSON.stringify(internalCheckAnswer, null, 2));
                    actualInternalCheckAnswer = internalCheckAnswer;
                    if (internalCheckAnswer.status !== "failure") { // e.g. {} means it exists
                        stillExists = true;
                        break; 
                    }
                }
                console.log(`[Retract Debug - After Internal Check Loop] stillExists: ${stillExists}, Last internalCheckAnswer: ${JSON.stringify(actualInternalCheckAnswer, null, 2)}`);
                if (stillExists) {
                    console.log(`[Retract Debug - Internal Check Result] Fact '${clauseForProlog}' FOUND after retract attempt.`);
                } else {
                    console.log(`[Retract Debug - Internal Check Result] Fact '${clauseForProlog}' NOT FOUND after retract attempt (good!).`);
                }
            } catch (e) {
                console.error(`[Retract Debug - Internal Check] Error during internal check query for '${clauseForProlog}':`, e);
                stillExists = true; 
                console.log(`[Retract Debug - Internal Check Result] Error caused fallback, assuming fact '${clauseForProlog}' might still exist.`);
            }

            if (!stillExists) {
                console.log(`Session ${sessionId}: Clause ${clauseForProlog} confirmed retracted by internal check.`);
                res.json({ success: true, message: `Clause retracted: ${clauseForProlog}` });
            } else {
                console.log(`Session ${sessionId}: Clause ${clauseForProlog} still exists after retract attempt (internal check).`);
                res.json({ success: false, message: `Clause ${clauseForProlog} still present after retract operation (verified by internal check).` });
            }
        } else {
            // This case should ideally be caught by 'status: failure' or 'status: error' above.
            // If we reach here, the retract query yielded something unexpected.
            console.warn(`Session ${sessionId}: Retract query for '${clauseForProlog}' yielded an unexpected result: ${JSON.stringify(actualRetractQueryAnswer, null, 2)}`);
            res.status(500).json({ success: false, message: `Retract query for '${clauseForProlog}' yielded an unexpected result.` });
        }
    } catch (error) {
        console.error(`Session ${sessionId}: Error retracting clause:`, error);
        if (error.message.startsWith('Failed to initialize Prolog session')) {
            return res.status(503).json({ error: error.message });
        }
        if (error.message && error.message.includes('existence_error(procedure')) {
            return res.status(400).json({ error: 'Invalid Prolog term for retract', details: `Possibly invalid syntax or predicate in '${clause}'. ${error.message}` });
        } else if (error.message && error.message.includes('syntax_error')) {
            return res.status(400).json({ error: 'Syntax error in retract clause', details: `The term '${clause}' has a syntax error. ${error.message}` });
        } else {
            res.status(500).json({ error: 'Failed to retract clause', details: error.message });
        }
    }
});

let server;

function startServer(port = PORT) {
    return new Promise((resolve) => {
        server = app.listen(port, () => {
            console.log(`MCP Prolog Server with session management listening on port ${server.address().port}`);
            resolve(server);
        });
    });
}

export async function startServerForTest() {
    return startServer(0); // Start on a dynamic port for testing
}

export function stopServer(instance) {
    return new Promise((resolve, reject) => {
        if (instance) {
            instance.close((err) => {
                if (err) {
                    console.error('Error closing server:', err);
                    return reject(err);
                }
                console.log('Server closed for testing.');
                activeSessions.clear(); // Clear sessions on server stop for clean tests
                resolve();
            });
        } else {
            resolve(); // No server instance to close
        }
    });
}

// Start the server only if this script is run directly
if (process.argv[1] === new URL(import.meta.url).pathname) {
    startServer();
}

// Graceful shutdown
process.on('SIGINT', () => {
    console.log('\nGracefully shutting down from SIGINT (Ctrl-C)');
    process.exit(0);
});

process.on('SIGTERM', () => {
    console.log('\nGracefully shutting down from SIGTERM');
    process.exit(0);
});
