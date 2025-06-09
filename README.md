# MCP Prolog Server with Trealla-js

This project implements an MCP (Multi-Component Protocol) server that allows clients, potentially driven by LLMs, to interact with a Prolog knowledge base. It uses Node.js, Express, and the `trealla-js` library to provide a Trealla Prolog environment.

## Features

-   Assert new facts and rules into the Prolog database.
-   Query the Prolog database and retrieve variable bindings.
-   Retract specific clauses from the database.
-   List all user-defined clauses currently in the database.
-   Powered by `trealla-js`, a WASM-based Trealla Prolog interpreter.

## Project Structure

-   `server.js`: The main Node.js Express server application.
-   `gemini_prolog_client.py`: A Python client script demonstrating how to interact with the server.
-   `package.json`: Defines project dependencies and scripts.
-   `README.md`: This file.

## Setup

1.  **Clone the repository (if you haven't already):**
    ```bash
    git clone https://github.com/Helvia/mcp-trealla.git
    cd mcp-trealla
    ```
2.  **Install Node.js dependencies:**
    ```bash
    npm install
    ```
3.  **Install Python client dependencies (for `gemini_prolog_client.py`):**
    It's recommended to use a virtual environment for Python projects.
    ```bash
    python -m venv venv
    source venv/bin/activate  # On Windows use `venv\Scripts\activate`
    pip install requests
    ```

## Running the Server

Start the Node.js server:

```bash
npm start
```

The server will typically run on `http://localhost:3000`.

## API Endpoints

The server exposes the following HTTP endpoints:

### 1. Assert Clause(s)

-   **Endpoint:** `POST /prolog/assert`
-   **Description:** Adds one or more Prolog clauses to the knowledge base.
-   **Request Body:** JSON object
    ```json
    {
        "clause": "father(john, mary). likes(jane, apples)."
    }
    ```
    *   `clause`: A string containing one or more complete Prolog clauses, each ending with a period.
-   **Success Response (200 OK):**
    ```json
    {
        "success": true,
        "message": "Clause asserted: father(john, mary). likes(jane, apples)."
    }
    ```
-   **Error Response (e.g., 400 Bad Request):**
    ```json
    {
        "error": "Clause is required"
    }
    ```

### 2. Query Knowledge Base

-   **Endpoint:** `POST /prolog/query`
-   **Description:** Executes a Prolog query and returns solutions.
-   **Request Body:** JSON object
    ```json
    {
        "query": "father(X, mary)."
    }
    ```
    *   `query`: A string containing a valid Prolog query (without the trailing period).
-   **Success Response (200 OK):**
    ```json
    {
        "success": true,
        "answers": [
            { "X": "john" }
        ]
    }
    ```
    Returns an empty array `[]` for `answers` if the query fails or has no solutions.
-   **Error Response (e.g., 400 Bad Request):**
    ```json
    {
        "error": "Query is required"
    }
    ```

### 3. List Clauses

-   **Endpoint:** `GET /prolog/listing`
-   **Description:** Retrieves all user-defined clauses currently in the knowledge base. System-internal predicates are filtered out.
-   **Request Body:** None
-   **Success Response (200 OK):**
    ```json
    {
        "success": true,
        "listing": "father(john,mary).\nlikes(jane,apples).\nmother(jane,mary).\nancestor(A,B) :-\n   mother(A,B).\nancestor(A,B) :-\n   father(A,B)."
    }
    ```
    If no user-defined clauses exist, `listing` will be an empty string.

### 4. Retract Clause

-   **Endpoint:** `POST /prolog/retract`
-   **Description:** Removes the first clause that unifies with the provided term.
-   **Request Body:** JSON object
    ```json
    {
        "clause": "likes(jane,X)"
    }
    ```
    *   `clause`: A string representing a Prolog term (without the trailing period). Variables are allowed.
-   **Success Response (if a clause was retracted):**
    ```json
    {
        "success": true,
        "retractedClause": "likes(jane,apples)"
    }
    ```
    The `retractedClause` shows the actual clause that was removed, with variables instantiated if applicable.
-   **Success Response (if no matching clause was found):**
    ```json
    {
        "success": false,
        "message": "No matching clause found for retract: likes(jane,X)"
    }
    ```
-   **Error Response (e.g., 400 Bad Request):**
    ```json
    {
        "error": "Clause (Prolog term string) for retract is required"
    }
    ```

## Running the Python Client

A Python script `gemini_prolog_client.py` is provided to demonstrate interaction with the server.

1.  Ensure the server is running.
2.  Ensure you have installed the `requests` library (see Setup section).
3.  Run the client:
    ```bash
    python gemini_prolog_client.py
    ```
    The client will perform a series of assert, query, and listing operations and print the results.

## Development Notes

-   The server uses `trealla-js` which runs Trealla Prolog in a WebAssembly environment.
-   The Python client includes placeholder "LLM simulation" functions to illustrate how natural language input might be converted into Prolog clauses/queries. These are very basic and would need significant enhancement for real-world use.
