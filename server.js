// MCP Prolog Server using trealla-js and Express

import express from 'express';
import { Prolog } from 'trealla';

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json()); // Middleware to parse JSON bodies

// Initialize Prolog
// We'll keep a global Prolog instance for now.
// For more complex scenarios, you might want to manage instances differently.
let pl;
async function initializeProlog() {
    pl = new Prolog();
    console.log('Prolog engine initialized.');
    // You can consult initial knowledge bases here if needed
    // await pl.consultText(':- use_module(library(lists)).');
}

async function main() {
    try {
        await initializeProlog(); // Ensures pl is initialized

        // --- MCP Resource Endpoints (to be defined) ---

        // Example: List available resources (Prolog databases/contexts)
        app.get('/resources', (req, res) => {
            // For now, let's assume a single global Prolog context
            res.json([{ name: 'global_prolog', uri: 'prolog:/global' }]);
        });

        // Example: Read resource (e.g., get all clauses or specific info)
        app.get('/resources/prolog/:contextId', (req, res) => {
            const { contextId } = req.params;
            if (contextId === 'global') {
                // This is a placeholder. We'll need a way to represent the Prolog state.
                res.json({ message: 'Prolog global context. Query or consult to interact.' });
            }
            else {
                res.status(404).send('Context not found');
            }
        });

        // --- Prolog Interaction Endpoints ---

        // Endpoint to add a clause (assert)
        app.post('/prolog/assert', async (req, res) => {
            const { clause } = req.body;
            if (!clause) {
                return res.status(400).json({ error: 'Clause is required' });
            }
            if (!pl) {
                return res.status(503).json({ error: 'Prolog engine not ready' });
            }

            try {
                // trealla-js consultText can be used to assert facts/rules
                // Ensure the clause ends with a period.
                const clauseToAssert = clause.trim().endsWith('.') ? clause.trim() : clause.trim() + '.';
                await pl.consultText(clauseToAssert);
                console.log(`Asserted: ${clauseToAssert}`);
                res.json({ success: true, message: `Clause asserted: ${clauseToAssert}` });
            } catch (error) {
                console.error('Error asserting clause:', error);
                res.status(500).json({ error: 'Failed to assert clause', details: error.message });
            }
        });

        // Endpoint to make a query
        app.post('/prolog/query', async (req, res) => {
            const { query } = req.body;
            if (!query) {
                return res.status(400).json({ error: 'Query is required' });
            }
            if (!pl) {
                return res.status(503).json({ error: 'Prolog engine not ready' });
            }

            try {
                // Ensure the query ends with a period.
                const queryToRun = query.trim().endsWith('.') ? query.trim() : query.trim() + '.';
                const answers = [];
                for await (const answer of pl.query(queryToRun)) {
                    const solution = {};
                    // Iterate over answer.answer which contains the variable bindings
                    for (const varName in answer.answer) {
                        if (Object.hasOwnProperty.call(answer.answer, varName)) {
                            const term = answer.answer[varName]; // This is likely a Term object
                            let processedValue = term && typeof term.toJS === 'function' ? term.toJS() : term;

                            // If toJS() returns an object like {functor: 'name', args: []} for atoms,
                            // extract the functor string.
                            if (typeof processedValue === 'object' && processedValue !== null && 
                                processedValue.hasOwnProperty('functor') && 
                                Array.isArray(processedValue.args) && processedValue.args.length === 0) {
                                processedValue = processedValue.functor;
                            }
                            // Add more sophisticated handling here if toJS() can return other complex structures
                            // that need further simplification for JSON (e.g., lists, compound terms).

                            solution[varName] = processedValue;
                        }
                    }
                    answers.push(solution);
                }
                res.json({ success: true, answers });
            } catch (error) {
                console.error('Error executing query:', error);
                res.status(500).json({ error: 'Failed to execute query', details: error.message });
            }
        });

        // Endpoint to get a listing of all clauses
        app.get('/prolog/listing', async (req, res) => {
            if (!pl) {
                return res.status(503).json({ error: 'Prolog engine not ready' });
            }

            try {
                const answers = [];
                // The 'listing.' predicate usually prints to stdout.
                // We need to see how trealla-js handles this. It might return a string or structured data.
                // For now, let's try to capture the output as if it's a normal query.
                // It's possible 'listing.' won't produce bindings in 'answer.answer' but might have side effects
                // or return the listing in a different part of the 'answer' object, or require a different API call.
                
                // Trealla's 'listing.' might not produce results in the same way as a query with variables.
                // It often prints directly. We might need to capture stdout or use a different approach.
                // Let's try querying it and log the raw answer to see what we get.
                // The 'listing.' predicate's output is captured in stdout for the *first* answer.
                // We expect only one 'answer' from 'listing.' which contains the full stdout.
                let listingText = '';
                const queryResult = await pl.query('listing.').next(); // Get the first (and likely only) result

                if (queryResult && !queryResult.done && queryResult.value) {
                    const answer = queryResult.value;
                    if (answer.stdout) {
                        const fullListing = answer.stdout;
                        const lines = fullListing.split('\n');
                        
                        const userClauses = [];
                        let currentClauseLines = [];
                        let isCurrentClauseSystem = false;

                        for (const line of lines) {
                            // Skip truly empty lines that might be between clauses
                            if (line.trim() === '') {
                                if (currentClauseLines.length > 0) { // If we are in a clause, preserve it for now
                                    currentClauseLines.push(line);
                                }
                                continue;
                            }

                            // Determine if this line starts a new clause (is not indented)
                            // Prolog `listing.` typically does not indent the first line of a clause.
                            const isNewClauseStart = (!line.startsWith(' ') && !line.startsWith('\t'));

                            if (isNewClauseStart) {
                                // Process the previously accumulated clause
                                if (currentClauseLines.length > 0 && !isCurrentClauseSystem) {
                                    userClauses.push(...currentClauseLines);
                                }
                                // Start a new clause
                                currentClauseLines = [line];
                                isCurrentClauseSystem = false; // Reset for the new clause
                            } else {
                                // This line is part of the current clause's body (or a malformed listing)
                                if (currentClauseLines.length === 0) {
                                    // Indented line without a preceding head, treat as start of a new (likely system) clause fragment
                                    currentClauseLines.push(line);
                                    // isCurrentClauseSystem remains its current state (likely false, will be set if rpc found)
                                } else {
                                    currentClauseLines.push(line);
                                }
                            }

                            // If any line in the current clause mentions wasm_generic:host_rpc, mark the whole clause as system
                            if (line.includes('wasm_generic:host_rpc')) {
                                isCurrentClauseSystem = true;
                            }
                        }

                        // Process the last accumulated clause after the loop
                        if (currentClauseLines.length > 0 && !isCurrentClauseSystem) {
                            userClauses.push(...currentClauseLines);
                        }
                        
                        // Join the user-defined clauses, then trim to remove leading/trailing newlines from the overall string.
                        // Also filter out any entirely empty strings that might have resulted from preserved empty lines within discarded system clauses.
                        listingText = userClauses.filter(l => l.trim() !== '' || userClauses.length === 1 && l === '').join('\n');
                    }
                }

                if (listingText) {
                    // Trim any leading/trailing newlines that might result from filtering
                    res.json({ success: true, listing: listingText.trim() });
                } else {
                    // If listingText is empty after filtering (e.g., only system predicates existed or stdout was empty)
                    res.json({ success: true, listing: '', message: "No user-defined clauses found or 'listing.' produced no relevant output." });
                }

            } catch (error) {
                console.error('Error executing listing:', error);
                res.status(500).json({ error: 'Failed to execute listing', details: error.message });
            }
        });

        // Endpoint to remove clauses (retract)
        // Retracting specific clauses can be complex. Prolog's retract/1 or retractall/1
        // typically operate on patterns. We might need a more sophisticated way to manage clauses
        // if fine-grained removal by exact text is needed, or manage them by ID.
        // For now, let's implement a simple retract based on a pattern.
        app.post('/prolog/retract', async (req, res) => {
            const { clausePattern } = req.body;
            if (!clausePattern) {
                return res.status(400).json({ error: 'Clause pattern for retract is required' });
            }
            if (!pl) {
                return res.status(503).json({ error: 'Prolog engine not ready' });
            }

            try {
                // Example: retractall(clausePattern).
                // This requires clausePattern to be a valid Prolog term pattern.
                const retractQuery = `retractall(${clausePattern}).`;
                // We execute this as a query that has a side effect.
                // Check if trealla-js handles side-effect queries like retractall correctly.
                // Typically, queries that modify the database return true/false.
                let success = false;
                for await (const _ of pl.query(retractQuery)) {
                    success = true; // If the query succeeds (even with no bindings), retractall worked.
                }
                if (success) {
                    console.log(`Retracted by pattern: ${clausePattern}`);
                    res.json({ success: true, message: `Clauses matching '${clausePattern}' retracted.` });
                } else {
                    // This part might be tricky; retractall might succeed (return true) even if nothing matched.
                    // We might need to query before and after if we need to confirm changes.
                    res.json({ success: true, message: `Retractall command for '${clausePattern}' executed. Check state to confirm effect.` });
                }

            } catch (error) {
                console.error('Error retracting clause:', error);
                res.status(500).json({ error: 'Failed to retract clause', details: error.message });
            }
        });


        app.listen(port, () => {
            console.log(`MCP Prolog server listening at http://localhost:${port}`);
        });

    } catch (err) {
        console.error('Failed to initialize Prolog or start server:', err);
        process.exit(1);
    }
}

main(); // Call the main function to start the server


// Graceful shutdown
process.on('SIGINT', async () => {
    console.log('Shutting down server...');
    if (pl) {
        // Perform any cleanup for Prolog if necessary
        // trealla-js Prolog instances might not need explicit closing unless they hold resources.
    }
    process.exit(0);
});
