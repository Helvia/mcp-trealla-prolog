import requests
import json

# import google.generativeai as genai # Uncomment if using actual Gemini API

# --- Configuration ---
PROLOG_SERVER_URL = "http://localhost:3000"
# genai.configure(api_key="YOUR_GEMINI_API_KEY") # Uncomment and set your API key

# --- Placeholder for LLM (Gemini) Interaction ---
def llm_generate_prolog_clause(natural_language_fact: str) -> str:
    """
    Placeholder function: In a real scenario, this would use an LLM
    to convert a natural language fact into a Prolog clause.
    Example: "The cat sat on the mat." -> "sits_on(cat, mat)."
    """
    print(f"\n[LLM Simulation] Asked to generate Prolog clause for: '{natural_language_fact}'")
    # This is a very simplistic example. Real conversion would be complex.
    if "father of" in natural_language_fact.lower():
        parts = natural_language_fact.lower().split("father of")
        father = parts[0].strip().split()[0].replace(" ", "_") # Get the first word before 'father of'
        child = parts[1].strip().replace(" ", "_")
        clause = f"father({father}, {child})."
        print(f"[LLM Simulation] Generated: {clause}")
        return clause
    elif "likes" in natural_language_fact.lower():
        parts = natural_language_fact.lower().split("likes")
        person = parts[0].strip().replace(" ", "_")
        thing = parts[1].strip().replace(" ", "_")
        clause = f"likes({person}, {thing})."
        print(f"[LLM Simulation] Generated: {clause}")
        return clause
    print("[LLM Simulation] Could not generate a simple clause for this example.")
    return "error(could_not_generate_from_nl)."

def llm_generate_prolog_query(natural_language_question: str) -> str:
    """
    Placeholder function: In a real scenario, this would use an LLM
    to convert a natural language question into a Prolog query.
    Example: "Who is the father of Mary?" -> "father(X, mary)."
    """
    print(f"\n[LLM Simulation] Asked to generate Prolog query for: '{natural_language_question}'")
    if "who is the father of" in natural_language_question.lower():
        child = natural_language_question.lower().split("who is the father of")[1].strip().replace(" ", "_").replace("?","")
        query_str = f"father(X, {child})."
        print(f"[LLM Simulation] Generated: {query_str}")
        return query_str
    elif "what does" in natural_language_question.lower() and "like" in natural_language_question.lower():
        person = natural_language_question.lower().split("what does")[1].split("like")[0].strip().replace(" ", "_")
        query_str = f"likes({person}, X)."
        print(f"[LLM Simulation] Generated: {query_str}")
        return query_str
    print("[LLM Simulation] Could not generate a simple query for this example.")
    return "error(could_not_generate_query_from_nl)."

# --- Prolog Server Interaction Functions ---
def assert_prolog_clause(clause: str):
    """Asserts a single clause or multiple clauses (as a single string) to the Prolog server."""
    endpoint = f"{PROLOG_SERVER_URL}/prolog/assert"
    payload = {"clause": clause}
    try:
        response = requests.post(endpoint, json=payload)
        response.raise_for_status() # Raise an exception for HTTP errors (4xx or 5xx)
        print(f"Assert response: {response.json()}")
        return response.json()
    except requests.exceptions.RequestException as e:
        print(f"Error asserting clause '{clause}': {e}")
        if e.response is not None:
            print(f"Server response: {e.response.text}")
        return None

def query_prolog(query: str):
    """Sends a query to the Prolog server and returns the answers."""
    endpoint = f"{PROLOG_SERVER_URL}/prolog/query"
    payload = {"query": query}
    try:
        response = requests.post(endpoint, json=payload)
        response.raise_for_status()
        result = response.json()
        print(f"Query response: {result}")
        return result.get('answers', [])
    except requests.exceptions.RequestException as e:
        print(f"Error querying '{query}': {e}")
        if e.response is not None:
            print(f"Server response: {e.response.text}")
        return None

# --- Main Execution Example ---
if __name__ == "__main__":
    print("--- Minimal Python Client for Prolog Server ---")

    # 1. LLM (simulation) generates a fact in natural language
    nl_fact1 = "John is the father of Mary"
    prolog_clause1 = llm_generate_prolog_clause(nl_fact1)
    if prolog_clause1 and not prolog_clause1.startswith("error"):
        assert_prolog_clause(prolog_clause1)

    nl_fact2 = "Jane likes apples"
    prolog_clause2 = llm_generate_prolog_clause(nl_fact2)
    if prolog_clause2 and not prolog_clause2.startswith("error"):
        assert_prolog_clause(prolog_clause2)

    # You can also assert multiple clauses as a single string
    multiple_clauses = "mother(jane, mary). ancestor(X,Y) :- mother(X,Y). ancestor(X,Y) :- father(X,Y)."
    print(f"\nAsserting multiple clauses directly: {multiple_clauses}")
    assert_prolog_clause(multiple_clauses)

    # 2. LLM (simulation) generates a question in natural language
    nl_question1 = "Who is the father of Mary?"
    prolog_query1 = llm_generate_prolog_query(nl_question1)
    if prolog_query1 and not prolog_query1.startswith("error"):
        answers1 = query_prolog(prolog_query1)
        if answers1 is not None:
            print(f"Answers to '{nl_question1}': {answers1}")

    nl_question2 = "What does Jane like?"
    prolog_query2 = llm_generate_prolog_query(nl_question2)
    if prolog_query2 and not prolog_query2.startswith("error"):
        answers2 = query_prolog(prolog_query2)
        if answers2 is not None:
            print(f"Answers to '{nl_question2}': {answers2}")

    # Example of a query that might have multiple answers or more complex structure
    print("\nQuerying for ancestors of mary:")
    ancestor_query = "ancestor(A, mary)."
    ancestor_answers = query_prolog(ancestor_query)
    if ancestor_answers is not None:
        print(f"Ancestors of Mary: {ancestor_answers}")

    # Get the listing of all clauses
    print("\nQuerying for listing of all clauses:")
    try:
        response = requests.get(f"{PROLOG_SERVER_URL}/prolog/listing")
        response.raise_for_status()
        listing_data = response.json()
        print(f"Listing response: {listing_data}")
        if listing_data.get('success'):
            if listing_data.get('listing'): 
                print(f"Current Prolog KB Listing:\n{listing_data['listing']}")
            elif listing_data.get('message'): 
                 print(f"Server message: {listing_data['message']}")
            else: 
                 print("Current Prolog KB Listing: (empty or no user-defined clauses found)")
        else: 
            print(f"Server reported an issue with listing: {listing_data.get('message', 'Unknown error')}")
    except requests.exceptions.RequestException as e:
        print(f"Error querying listing: {e}")
        if e.response is not None:
            print(f"Server response: {e.response.text}")

    print("\n--- Client script finished ---")
