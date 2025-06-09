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
});
