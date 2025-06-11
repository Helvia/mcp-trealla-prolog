// Copyright (c) 2025 Helvia.ai
// This software is licensed under the MIT License.
// See the LICENSE file for details.

// Basic tests for MCP Prolog Server
import request from 'supertest';
import { app, stopServer, startServerForTest } from './server.js'; // Assuming app is exported from server.js
import { v4 as uuidv4 } from 'uuid';

describe('MCP Prolog Server API', () => {
    let serverInstance;
    let sessionId;

    beforeAll(async () => {
        serverInstance = await startServerForTest(); // Start server on a dynamic port for testing
    });

    afterAll(async () => {
        await stopServer(serverInstance);
    });

    beforeEach(() => {
        sessionId = uuidv4(); // New session for each test
        console.log(`Using Session ID for test: ${sessionId}`);
    });

    test('POST /session/:sessionId/prolog/assert - should assert a fact', async () => {
        const fact = 'test_fact(unit_test).';
        const response = await request(app)
            .post(`/session/${sessionId}/prolog/assert`)
            .send({ clause: fact });
        expect(response.statusCode).toBe(200);
        expect(response.body.success).toBe(true);
        expect(response.body.message).toContain('Clause asserted');
    });

    test('POST /session/:sessionId/prolog/query - should query an asserted fact', async () => {
        const fact = 'query_test_fact(yes).';
        await request(app)
            .post(`/session/${sessionId}/prolog/assert`)
            .send({ clause: fact });

        const query = 'query_test_fact(X).';
        const response = await request(app)
            .post(`/session/${sessionId}/prolog/query`)
            .send({ query: query });
        
        expect(response.statusCode).toBe(200);
        expect(response.body.success).toBe(true);
        expect(response.body.answers).toEqual([{ X: 'yes' }]);
    });

    test('GET /session/:sessionId/prolog/listing - should list asserted facts', async () => {
        const fact1 = 'listing_fact_1(a).';
        const fact2 = 'listing_fact_2(b).';
        await request(app).post(`/session/${sessionId}/prolog/assert`).send({ clause: fact1 });
        await request(app).post(`/session/${sessionId}/prolog/assert`).send({ clause: fact2 });

        const response = await request(app).get(`/session/${sessionId}/prolog/listing`);
        expect(response.statusCode).toBe(200);
        expect(response.body.success).toBe(true);
        expect(response.body.listing).toContain('listing_fact_1(a).');
        expect(response.body.listing).toContain('listing_fact_2(b).');
    });

    test('POST /session/:sessionId/prolog/query - should return empty results for a non-existent fact', async () => {
        const query = 'non_existent_fact(X).';
        const response = await request(app)
            .post(`/session/${sessionId}/prolog/query`)
            .send({ query: query });
        
        expect(response.statusCode).toBe(200);
        expect(response.body.success).toBe(true);
        expect(response.body.answers).toEqual([]);
    });

    describe('Retract Operations', () => {
        const retractTestFact = 'retract_me(please).';

        beforeEach(async () => {
            // Declare retract_me/1 as dynamic before asserting
            const dynamicDeclPayload = { clause: ':- dynamic(retract_me/1).' };
            console.log(`[Test Setup] Declaring dynamic: ${dynamicDeclPayload.clause} for session ${sessionId}`);
            const dynamicDeclResponse = await request(app)
                .post(`/session/${sessionId}/prolog/assert`)
                .send(dynamicDeclPayload);
            console.log('[Test Setup] Dynamic declaration response status:', dynamicDeclResponse.statusCode);
            console.log('[Test Setup] Dynamic declaration response body:', dynamicDeclResponse.body);
            expect(dynamicDeclResponse.statusCode).toBe(200); // Expect success for the HTTP request itself
            // Note: Prolog's response to ':- dynamic' might vary. We primarily care that the predicate becomes dynamic.

            // Ensure the fact exists before each retract test
            console.log(`[Test Setup] Asserting fact: ${retractTestFact} for session ${sessionId}`);
            const assertResponse = await request(app)
                .post(`/session/${sessionId}/prolog/assert`)
                .send({ clause: retractTestFact });
            console.log('[Test Setup] Assert fact response status:', assertResponse.statusCode);
            console.log('[Test Setup] Assert fact response body:', assertResponse.body);
            expect(assertResponse.statusCode).toBe(200); // Pre-condition
            expect(assertResponse.body.success).toBe(true); // Asserting the actual fact should succeed
        });

        test('POST /session/:sessionId/prolog/retract - should retract an asserted fact', async () => {
            // Verify it's there before retract
            let queryResponse = await request(app)
                .post(`/session/${sessionId}/prolog/query`)
                .send({ query: 'retract_me(X).' });
            expect(queryResponse.body.answers).toEqual([{ X: 'please' }]);

            const retractResponse = await request(app)
                .post(`/session/${sessionId}/prolog/retract`)
                .send({ clause: retractTestFact });
            console.log('Retract response in test:', retractResponse.body);
            expect(retractResponse.statusCode).toBe(200);
            expect(retractResponse.body.success).toBe(true); // This is the core assertion we are testing

            // Verify it's gone with a query
            queryResponse = await request(app)
                .post(`/session/${sessionId}/prolog/query`)
                .send({ query: 'retract_me(X).' });
            console.log('Post-retract query response in test:', queryResponse.body);
            expect(queryResponse.body.success).toBe(true);
            expect(queryResponse.body.answers).toEqual([]); // Should be empty

            // Verify it's gone with listing
            const listingResponse = await request(app).get(`/session/${sessionId}/prolog/listing`);
            console.log('Post-retract listing response in test:', listingResponse.body.listing);
            expect(listingResponse.statusCode).toBe(200);
            expect(listingResponse.body.listing).not.toContain('retract_me(please).');
        });
    // End of Retract Operations describe block
    });

    describe('Complex Clause Management', () => {
        beforeEach(async () => {
            // Declare predicates as dynamic for this suite
            const dynamicDecls = [
                ':- dynamic(multi_assert_fact/1).',
                ':- dynamic(multi_retract_fact/1).',
                ':- dynamic(re_assert_fact/1).'
            ];
            for (const decl of dynamicDecls) {
                const declResponse = await request(app)
                    .post(`/session/${sessionId}/prolog/assert`)
                    .send({ clause: decl });
                expect(declResponse.statusCode).toBe(200);
                // Ensure the dynamic declaration itself was successful if the server provides such feedback
                // For now, we rely on subsequent operations to implicitly test this.
            }
        });

        test('should handle multiple assertions and list them correctly', async () => {
            const factsToAssert = [
                'multi_assert_fact(one).',
                'multi_assert_fact(two).',
                'multi_assert_fact(three).'
            ];
            for (const fact of factsToAssert) {
                const assertResponse = await request(app)
                    .post(`/session/${sessionId}/prolog/assert`)
                    .send({ clause: fact });
                expect(assertResponse.statusCode).toBe(200);
                expect(assertResponse.body.success).toBe(true);
            }

            // Query for each individually (ground query)
            let queryResponse = await request(app).post(`/session/${sessionId}/prolog/query`).send({ query: 'multi_assert_fact(one).' });
            expect(queryResponse.body.answers).toEqual([{}]);
            queryResponse = await request(app).post(`/session/${sessionId}/prolog/query`).send({ query: 'multi_assert_fact(two).' });
            expect(queryResponse.body.answers).toEqual([{}]);
            queryResponse = await request(app).post(`/session/${sessionId}/prolog/query`).send({ query: 'multi_assert_fact(three).' });
            expect(queryResponse.body.answers).toEqual([{}]);

            // Query with a variable
            queryResponse = await request(app).post(`/session/${sessionId}/prolog/query`).send({ query: 'multi_assert_fact(X).' });
            expect(queryResponse.body.success).toBe(true);
            expect(queryResponse.body.answers).toHaveLength(3);
            expect(queryResponse.body.answers).toEqual(expect.arrayContaining([
                { X: 'one' },
                { X: 'two' },
                { X: 'three' }
            ]));

            // Check listing
            const listingResponse = await request(app).get(`/session/${sessionId}/prolog/listing`);
            expect(listingResponse.statusCode).toBe(200);
            expect(listingResponse.body.success).toBe(true);
            expect(listingResponse.body.listing).toContain('multi_assert_fact(one).');
            expect(listingResponse.body.listing).toContain('multi_assert_fact(two).');
            expect(listingResponse.body.listing).toContain('multi_assert_fact(three).');
        });

        test('should handle multiple retractions and list remaining correctly', async () => {
            const factsToAssert = [
                'multi_retract_fact(alpha).',
                'multi_retract_fact(beta).',
                'multi_retract_fact(gamma).'
            ];
            for (const fact of factsToAssert) {
                await request(app).post(`/session/${sessionId}/prolog/assert`).send({ clause: fact });
            }

            // Retract alpha and gamma
            let retractResponse = await request(app).post(`/session/${sessionId}/prolog/retract`).send({ clause: 'multi_retract_fact(alpha).' });
            expect(retractResponse.statusCode).toBe(200);
            expect(retractResponse.body.success).toBe(true);
            retractResponse = await request(app).post(`/session/${sessionId}/prolog/retract`).send({ clause: 'multi_retract_fact(gamma).' });
            expect(retractResponse.statusCode).toBe(200);
            expect(retractResponse.body.success).toBe(true);

            // Query for alpha (should be gone)
            let queryResponse = await request(app).post(`/session/${sessionId}/prolog/query`).send({ query: 'multi_retract_fact(alpha).' });
            expect(queryResponse.body.answers).toEqual([]);
            // Query for beta (should be present)
            queryResponse = await request(app).post(`/session/${sessionId}/prolog/query`).send({ query: 'multi_retract_fact(beta).' });
            expect(queryResponse.body.answers).toEqual([{}]); // Ground query success
            // Query for gamma (should be gone)
            queryResponse = await request(app).post(`/session/${sessionId}/prolog/query`).send({ query: 'multi_retract_fact(gamma).' });
            expect(queryResponse.body.answers).toEqual([]);

            // Check listing
            const listingResponse = await request(app).get(`/session/${sessionId}/prolog/listing`);
            expect(listingResponse.statusCode).toBe(200);
            expect(listingResponse.body.listing).not.toContain('multi_retract_fact(alpha).');
            expect(listingResponse.body.listing).toContain('multi_retract_fact(beta).');
            expect(listingResponse.body.listing).not.toContain('multi_retract_fact(gamma).');
            // The dynamic declaration itself will be in the listing
            // expect(listingResponse.body.listing).toMatch(/:-\s*dynamic\s*multi_retract_fact\/1\./); // Dynamic declarations might not appear in listing
        });

        test('should handle asserting, retracting, and re-asserting a fact', async () => {
            const fact = 're_assert_fact(initial).';

            // 1. Assert
            await request(app).post(`/session/${sessionId}/prolog/assert`).send({ clause: fact });
            let queryResponse = await request(app).post(`/session/${sessionId}/prolog/query`).send({ query: fact });
            expect(queryResponse.body.answers).toEqual([{}]);

            // 2. Retract
            await request(app).post(`/session/${sessionId}/prolog/retract`).send({ clause: fact });
            queryResponse = await request(app).post(`/session/${sessionId}/prolog/query`).send({ query: fact });
            expect(queryResponse.body.answers).toEqual([]);

            // 3. Re-assert
            await request(app).post(`/session/${sessionId}/prolog/assert`).send({ clause: fact });
            queryResponse = await request(app).post(`/session/${sessionId}/prolog/query`).send({ query: fact });
            expect(queryResponse.body.answers).toEqual([{}]);

            // Check listing
            const listingResponse = await request(app).get(`/session/${sessionId}/prolog/listing`);
            expect(listingResponse.statusCode).toBe(200);
            expect(listingResponse.body.listing).toContain(fact);
            // expect(listingResponse.body.listing).toMatch(/:-\s*dynamic\s*re_assert_fact\/1\./); // Dynamic declarations might not appear in listing
        });
    }); // End of Complex Clause Management describe block

    describe('Comprehensive Retraction Scenarios', () => {
        beforeEach(async () => {
            // Declare predicates as dynamic for this suite
            const dynamicDecls = [
                ':- dynamic(loves_mary_test/2).',
                ':- dynamic(knows_mary_test/2).',
                ':- dynamic(unrelated_fact/1).'
            ];
            for (const decl of dynamicDecls) {
                const declResponse = await request(app)
                    .post(`/session/${sessionId}/prolog/assert`)
                    .send({ clause: decl });
                expect(declResponse.statusCode).toBe(200);
            }
        });

        test('should retract all clauses mentioning a specific name (e.g., mary) across predicates', async () => {
            // 1. Assert facts involving 'mary' and some unrelated facts
            const maryFacts = [
                'loves_mary_test(john, mary).',
                'loves_mary_test(mary, steve).',
                'knows_mary_test(susan, mary).',
                'knows_mary_test(mary, bob).'
            ];
            const otherFact = 'unrelated_fact(something_else).';

            for (const fact of maryFacts) {
                await request(app).post(`/session/${sessionId}/prolog/assert`).send({ clause: fact });
            }
            await request(app).post(`/session/${sessionId}/prolog/assert`).send({ clause: otherFact });

            // Verify initial state
            let listingResponse = await request(app).get(`/session/${sessionId}/prolog/listing`);
            expect(listingResponse.body.listing).toContain('loves_mary_test(john,mary).');
            expect(listingResponse.body.listing).toContain('loves_mary_test(mary,steve).');
            expect(listingResponse.body.listing).toContain('knows_mary_test(susan,mary).');
            expect(listingResponse.body.listing).toContain('knows_mary_test(mary,bob).');
            expect(listingResponse.body.listing).toContain('unrelated_fact(something_else).');

            // 2. Retract all clauses involving 'mary'
            // These patterns simulate what Gemini might generate for "retract all about mary for loves_mary_test and knows_mary_test"
            const retractions = [
                'loves_mary_test(X, mary).', // Retracts loves_mary_test(john, mary)
                'loves_mary_test(mary, Y).', // Retracts loves_mary_test(mary, steve)
                'knows_mary_test(Z, mary).', // Retracts knows_mary_test(susan, mary)
                'knows_mary_test(mary, W).'  // Retracts knows_mary_test(mary, bob)
            ];

            for (const clause of retractions) {
                // Prolog's retract/1 with variables removes one matching instance at a time.
                // So, we might need to call it multiple times if the same pattern matches multiple facts.
                // For this test, each pattern is designed to match one of the asserted facts uniquely.
                const retractResponse = await request(app)
                    .post(`/session/${sessionId}/prolog/retract`)
                    .send({ clause: clause });
                expect(retractResponse.statusCode).toBe(200);
                // Check for success or if it reports no matching clause (if a previous retract already got it)
                expect(retractResponse.body.success || retractResponse.body.message.includes('No matching clause found')).toBeTruthy();
            }

            // 3. Verify 'mary' facts are gone, unrelated fact remains
            listingResponse = await request(app).get(`/session/${sessionId}/prolog/listing`);
            expect(listingResponse.body.listing).not.toContain('loves_mary_test(john,mary).');
            expect(listingResponse.body.listing).not.toContain('loves_mary_test(mary,steve).');
            expect(listingResponse.body.listing).not.toContain('knows_mary_test(susan,mary).');
            expect(listingResponse.body.listing).not.toContain('knows_mary_test(mary,bob).');
            expect(listingResponse.body.listing).toContain('unrelated_fact(something_else).');

            // Also verify with queries
            let queryResponse = await request(app).post(`/session/${sessionId}/prolog/query`).send({ query: 'loves_mary_test(A,B).' });
            expect(queryResponse.body.answers).toEqual([]);
            queryResponse = await request(app).post(`/session/${sessionId}/prolog/query`).send({ query: 'knows_mary_test(C,D).' });
            expect(queryResponse.body.answers).toEqual([]);
            queryResponse = await request(app).post(`/session/${sessionId}/prolog/query`).send({ query: 'unrelated_fact(E).' });
            expect(queryResponse.body.answers).toEqual([{ E: 'something_else' }]);
        });
    }); // End of Comprehensive Retraction Scenarios describe block

    describe('Multi-Session Isolation Tests', () => {
        let sessionIdA;
        let sessionIdB;

        beforeEach(() => {
            sessionIdA = uuidv4();
            sessionIdB = uuidv4();
            console.log(`Using Session ID A: ${sessionIdA} and Session ID B: ${sessionIdB} for multi-session test`);
        });

        test('should maintain separate knowledge bases for different sessions', async () => {
            const factA = 'fact_for_a(unique_a).';
            const factB = 'fact_for_b(unique_b).';
            const predicateA = 'fact_for_a/1';
            const predicateB = 'fact_for_b/1';

            // Setup for Session A
            console.log(`[Test Log] Setting up Session A (${sessionIdA})`);
            console.log(`[Test Log] Declaring ${predicateA} dynamic for Session A`);
            const dynDeclA = await request(app).post(`/session/${sessionIdA}/prolog/assert`).send({ clause: `:- dynamic(${predicateA}).` });
            console.log(`[Test Log] Dynamic declaration for A status: ${dynDeclA.statusCode}, body: ${JSON.stringify(dynDeclA.body)}`);
            expect(dynDeclA.statusCode).toBe(200); // Ensure dynamic declaration itself worked

            console.log(`[Test Log] Asserting ${factA} into Session A`);
            let assertResponseA = await request(app).post(`/session/${sessionIdA}/prolog/assert`).send({ clause: factA });
            console.log(`[Test Log] Assert factA status: ${assertResponseA.statusCode}, body: ${JSON.stringify(assertResponseA.body)}`);
            expect(assertResponseA.statusCode).toBe(200);
            expect(assertResponseA.body.success).toBe(true);

            // Setup for Session B
            console.log(`[Test Log] Setting up Session B (${sessionIdB})`);
            console.log(`[Test Log] Declaring ${predicateB} dynamic for Session B`);
            const dynDeclB = await request(app).post(`/session/${sessionIdB}/prolog/assert`).send({ clause: `:- dynamic(${predicateB}).` });
            console.log(`[Test Log] Dynamic declaration for B status: ${dynDeclB.statusCode}, body: ${JSON.stringify(dynDeclB.body)}`);
            expect(dynDeclB.statusCode).toBe(200); // Ensure dynamic declaration itself worked
            
            console.log(`[Test Log] Asserting ${factB} into Session B`);
            let assertResponseB = await request(app).post(`/session/${sessionIdB}/prolog/assert`).send({ clause: factB });
            console.log(`[Test Log] Assert factB status: ${assertResponseB.statusCode}, body: ${JSON.stringify(assertResponseB.body)}`);
            expect(assertResponseB.statusCode).toBe(200);
            expect(assertResponseB.body.success).toBe(true);

            // Verify sessionIdA
            let queryAforA = await request(app).post(`/session/${sessionIdA}/prolog/query`).send({ query: factA });
            expect(queryAforA.body.answers).toEqual([{}]);

            let queryAforB = await request(app).post(`/session/${sessionIdA}/prolog/query`).send({ query: factB });
            expect(queryAforB.body.answers).toEqual([]);
            
            let listingA = await request(app).get(`/session/${sessionIdA}/prolog/listing`);
            expect(listingA.body.listing).toContain('fact_for_a(unique_a)');
            expect(listingA.body.listing).not.toContain('fact_for_b(unique_b)');

            // Verify sessionIdB
            let queryBforB = await request(app).post(`/session/${sessionIdB}/prolog/query`).send({ query: factB });
            expect(queryBforB.body.answers).toEqual([{}]);

            let queryBforA = await request(app).post(`/session/${sessionIdB}/prolog/query`).send({ query: factA });
            expect(queryBforA.body.answers).toEqual([]);

            let listingB = await request(app).get(`/session/${sessionIdB}/prolog/listing`);
            expect(listingB.body.listing).toContain('fact_for_b(unique_b)');
            expect(listingB.body.listing).not.toContain('fact_for_a(unique_a)');
        });
    });
});
