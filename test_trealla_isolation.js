// test_trealla_isolation.js
import { Prolog, load } from 'trealla';

(async () => {
    try {
        console.log("Attempting to load Trealla WASM module...");
        await load(); // Ensure WASM is loaded before creating Prolog instances
        console.log("Trealla WASM module loaded successfully.");

        // Existing testIsolation function (preserved)
        async function testIsolation() {
            console.log("\n--- Starting Trealla Prolog Instance Isolation Test ---");

            try {
                console.log("Creating Prolog instance 1 (pl1)...");
                const pl1 = new Prolog();

                console.log("Creating Prolog instance 2 (pl2)...");
                const pl2 = new Prolog();

                console.log("\nAsserting 'animal(cat).' into pl1...");
                for await (const _ of pl1.query("assertz(animal(cat)).")) {}

                console.log("Asserting 'plant(rose).' into pl2...");
                for await (const _ of pl2.query("assertz(plant(rose)).")) {}

                console.log("\nQuerying 'animal(X).' from pl1:");
                let pl1Animals = [];
                for await (const answer of pl1.query("animal(X).")) {
                    pl1Animals.push(answer.answer.X.functor);
                }
                console.log("pl1 animals:", pl1Animals); // Expected: ['cat']

                console.log("\nQuerying 'plant(Y).' from pl2:");
                let pl2Plants = [];
                for await (const answer of pl2.query("plant(Y).")) {
                    pl2Plants.push(answer.answer.Y.functor);
                }
                console.log("pl2 plants:", pl2Plants); // Expected: ['rose']

                console.log("\nQuerying 'plant(Z).' from pl1 (should be empty):");
                let pl1Plants = [];
                for await (const answer of pl1.query("plant(Z).")) {
                    if (answer && answer.answer && typeof answer.answer.Z !== 'undefined' && answer.answer.Z !== null) {
                        pl1Plants.push(answer.answer.Z.functor);
                    }
                }
                console.log("pl1 plants:", pl1Plants); // Expected: []

                console.log("\nQuerying 'animal(W).' from pl2 (should be empty):");
                let pl2Animals = [];
                for await (const answer of pl2.query("animal(W).")) {
                    if (answer && answer.answer && typeof answer.answer.W !== 'undefined' && answer.answer.W !== null) {
                        pl2Animals.push(answer.answer.W.functor);
                    }
                }
                console.log("pl2 animals:", pl2Animals); // Expected: []

                if (
                    pl1Animals.length === 1 && pl1Animals[0] === 'cat' &&
                    pl2Plants.length === 1 && pl2Plants[0] === 'rose' &&
                    pl1Plants.length === 0 &&
                    pl2Animals.length === 0
                ) {
                    console.log("\nSUCCESS: Trealla Prolog instances appear to be isolated.");
                } else {
                    console.error("\nFAILURE: Trealla Prolog instances DO NOT appear to be isolated.");
                    console.error("Details:");
                    console.error("pl1 animals (expected ['cat']):", pl1Animals);
                    console.error("pl2 plants (expected ['rose']):", pl2Plants);
                    console.error("pl1 plants (expected []):", pl1Plants);
                    console.error("pl2 animals (expected []):", pl2Animals);
                }
            } catch (error) {
                console.error("An error occurred during the isolation test:", error);
            }
            console.log("--- Finished Trealla Prolog Instance Isolation Test ---");
        }

        // New testRetractBehavior function
        async function testRetractBehavior() {
            console.log("\n\n--- Starting Trealla Retract Behavior Test ---");
            const pl = new Prolog();
            const testFactTerm = "retractable_fact(for_test)"; // term for assert/retract/query
            const testFactQuery = `retractable_fact(X).`;

            try {
                // 1. Assert the fact
                console.log(`Asserting: ${testFactTerm}.`);
                for await (const _ of pl.query(`assertz(${testFactTerm}).`)) {}
                console.log("Fact asserted.");

                // Verify with listing before retract
                console.log("\nListing BEFORE retract:");
                const listingResultBefore = await pl.query("listing.").next();
                if (listingResultBefore && !listingResultBefore.done && listingResultBefore.value && typeof listingResultBefore.value.stdout === 'string') {
                    console.log(listingResultBefore.value.stdout || "<empty listing>");
                    if (!listingResultBefore.value.stdout.includes(testFactTerm)) {
                        console.error("ERROR: Fact NOT FOUND in listing immediately after assert!");
                    }
                } else {
                    console.error("ERROR: Could not get listing before retract or stdout missing.");
                }

                // 2. Retract the fact
                console.log(`\nRetracting: ${testFactTerm}`);
                let retractQuerySucceeded = false;
                // Fully consume the iterator for retract
                for await (const _ of pl.query(`retract(${testFactTerm}).`)) {
                    retractQuerySucceeded = true;
                }
                if (retractQuerySucceeded) {
                    console.log("Retract query was successful (yielded a solution, indicating a matching clause was found and retracted).");
                } else {
                    console.warn("Retract query yielded no solutions (fact might not have existed or matched for retract).");
                }

                // 3. Query for the fact immediately after retract
                console.log(`\nQuerying for '${testFactQuery}' immediately AFTER retract:`);
                let foundByDirectQueryAfterRetract = false; // Renamed for clarity
                const detailsOfAnswersAfterRetract = []; // Renamed for clarity

                for await (const answer of pl.query(testFactQuery)) {
                    foundByDirectQueryAfterRetract = true;
                    console.log("DEBUG: Raw 'answer' object from direct query after retract:", JSON.stringify(answer, null, 2));
                    if (answer.answer) {
                        if (answer.answer.X && typeof answer.answer.X.toProlog === 'function') { // Check if X is a Term from trealla-js
                            detailsOfAnswersAfterRetract.push(`X = ${answer.answer.X.toProlog()}`);
                        } else if (Object.keys(answer.answer).length === 0) {
                            // This case means the query succeeded (e.g. found a ground fact) but had no variables to bind,
                            // or variables in the query were already instantiated and matched.
                            detailsOfAnswersAfterRetract.push("(query succeeded, no new bindings returned / empty answer object {})");
                        } else {
                            // Other structures for answer.answer
                            detailsOfAnswersAfterRetract.push(`(complex/unexpected answer.answer structure: ${JSON.stringify(answer.answer)})`);
                        }
                    } else if (answer.result === true && Object.keys(answer).length === 1 && typeof answer.result === 'boolean') {
                        // Handle cases where answer might be just { result: true } for success on ground query
                         detailsOfAnswersAfterRetract.push("(query returned { result: true }, fact likely still exists)");
                    } else {
                        detailsOfAnswersAfterRetract.push("(no 'answer.answer' property, or unexpected structure in query result)");
                    }
                }

                if (foundByDirectQueryAfterRetract && detailsOfAnswersAfterRetract.length > 0) {
                    console.log(`Fact FOUND by direct query after retract. Details: ${detailsOfAnswersAfterRetract.join('; ')}`);
                } else {
                    console.log("Fact NOT FOUND by direct query after retract (iterator yielded no solutions).");
                }

                // 4. Perform a listing query after retract and direct query
                console.log("\nListing AFTER retract and subsequent query:");
                const listingResultAfter = await pl.query("listing.").next();
                let factInListingAfter = false;
                if (listingResultAfter && !listingResultAfter.done && listingResultAfter.value && typeof listingResultAfter.value.stdout === 'string') {
                    const listingOutput = listingResultAfter.value.stdout;
                    console.log(listingOutput || "<empty listing>");
                    if (listingOutput.includes(testFactTerm)) {
                        factInListingAfter = true;
                    }
                } else {
                    console.error("ERROR: Could not get listing after retract or stdout missing.");
                }

                if (factInListingAfter) {
                    console.warn("Fact IS PRESENT in listing after retract.");
                } else {
                    console.log("Fact IS NOT PRESENT in listing after retract.");
                }

                // Conclusion for Retract Behavior Test
                console.log("\n--- Retract Behavior Test Summary ---");
                if (!foundByDirectQueryAfterRetract && !factInListingAfter) {
                    console.log("RESULT: SUCCESS - Fact GONE from query AND GONE from listing.");
                } else if (foundByDirectQueryAfterRetract && factInListingAfter) {
                    console.log("RESULT: NO CHANGE - Fact PRESENT in query AND PRESENT in listing (retract ineffective or fact re-asserted?).");
                } else if (!foundByDirectQueryAfterRetract && factInListingAfter) {
                    console.error("RESULT: INCONSISTENCY DETECTED - Fact GONE from query BUT PRESENT in listing!");
                } else if (foundByDirectQueryAfterRetract && !factInListingAfter) {
                    console.warn("RESULT: UNEXPECTED - Fact PRESENT in query BUT GONE from listing.");
                } else { 
                     if (!retractQuerySucceeded && !foundByDirectQueryAfterRetract && !factInListingAfter) {
                        console.log("RESULT: CONSISTENT - Fact was not present for retract, not found by query, and not in listing.");
                     } else {
                        console.warn("RESULT: UNCERTAIN - Check logs for details. Retract success:", retractQuerySucceeded, "Found by query:", foundByDirectQueryAfterRetract, "In listing:", factInListingAfter);
                     }
                }

            } catch (error) {
                console.error("An error occurred during the retract behavior test:", error);
            }
            console.log("--- Finished Trealla Retract Behavior Test ---");
        }

        // Call the desired test function(s)
        // await testIsolation(); // You can uncomment this to run it as well
        await testRetractBehavior();

    } catch (error) {
        console.error("Error at top level (e.g., during WASM load or test setup):", error);
    }
})();