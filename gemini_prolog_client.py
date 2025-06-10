import requests
import json
import uuid

# --- Session Configuration ---
SESSION_ID = str(uuid.uuid4())
print(f"Python client using Session ID: {SESSION_ID}")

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
    endpoint = f"{PROLOG_SERVER_URL}/session/{SESSION_ID}/prolog/assert"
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
    endpoint = f"{PROLOG_SERVER_URL}/session/{SESSION_ID}/prolog/query"
    payload = {"query": query}
    try:
        response = requests.post(endpoint, json=payload)
        response.raise_for_status()
        result = response.json()
        print(f"Query response (inside query_prolog, before return): Type={type(result)}, Value={result}")
        return result
    except requests.exceptions.RequestException as e:
        print(f"Error querying '{query}': {e}")
        if e.response is not None:
            print(f"Server response: {e.response.text}")
        return None

def retract_prolog_clause(clause: str):
    """Retracts a single clause from the Prolog server for the current session."""
    endpoint = f"{PROLOG_SERVER_URL}/session/{SESSION_ID}/prolog/retract"
    payload = {"clause": clause}
    try:
        response = requests.post(endpoint, json=payload)
        response.raise_for_status()
        result = response.json()
        print(f"Retract response: {result}")
        return result
    except requests.exceptions.RequestException as e:
        print(f"Error retracting clause '{clause}': {e}")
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
    multi_clause_fact_string = "mother(jane, mary). ancestor(X,Y) :- mother(X,Y). ancestor(X,Y) :- father(X,Y)."
    print(f"\nAsserting multiple clauses directly from string: {multi_clause_fact_string}")
    individual_clauses = [c.strip() + "." for c in multi_clause_fact_string.split('.') if c.strip()]
    for clause_to_assert in individual_clauses:
        print(f"Asserting individual clause: {clause_to_assert}")
        assert_prolog_clause(clause_to_assert)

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
        response = requests.get(f"{PROLOG_SERVER_URL}/session/{SESSION_ID}/prolog/listing")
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

        # 4. Test retract
    print("\n--- Testing Retract ---")
    # Assert a fact to be retracted
    fact_to_retract = "temporary_fact(test_retract)."
    print(f"Asserting for retraction test: {fact_to_retract}")
    assert_prolog_clause(fact_to_retract)

    # List to confirm it's there
    print("\nListing after asserting temporary_fact:")
    try:
        response = requests.get(f"{PROLOG_SERVER_URL}/session/{SESSION_ID}/prolog/listing")
        response.raise_for_status()
        listing_data = response.json()
        if listing_data.get('success') and listing_data.get('listing'):
            print(f"Current Prolog KB Listing:\n{listing_data['listing']}")
        else:
            print("Could not get listing or listing was empty after asserting temporary_fact.")
    except requests.exceptions.RequestException as e:
        print(f"Error querying listing: {e}")

    # Retract the fact
    print(f"\nRetracting: {fact_to_retract}")
    retract_result = retract_prolog_clause(fact_to_retract)
    if retract_result and retract_result.get('success'):
        print(f"Server retract response: {retract_result.get('message')}")
    else:
        print(f"Failed to retract or no matching clause: {retract_result}")

    # Query specifically for the retracted fact
    # The fact_to_retract includes a period at the end, so strip it for the query
    query_term_after_retract = fact_to_retract.rstrip('.') 
    print(f"\nQuerying for '{query_term_after_retract}' after retract attempt:")
    query_response_after_retract = query_prolog(query_term_after_retract)
    print(f"Query response (in main block, after call): Type={type(query_response_after_retract)}, Value={query_response_after_retract}")
    # query_prolog returns a dict like {'success': True, 'answers': [...]} or None
    if query_response_after_retract and isinstance(query_response_after_retract, dict) and query_response_after_retract.get('success'):
        answers = query_response_after_retract.get('answers')
        if answers: # This will be true if answers is not empty, e.g., [{}] for a successful ground query
            print(f"Query for '{query_term_after_retract}' SUCCEEDED, answers: {answers} (fact IS STILL PRESENT)")
        else: # This means 'answers' list is empty
            print(f"Query for '{query_term_after_retract}' SUCCEEDED but returned NO answers (fact IS GONE).")
    elif query_response_after_retract and not query_response_after_retract.get('success'):
        print(f"Query for '{query_term_after_retract}' FAILED server-side: {query_response_after_retract.get('message', 'No message')}")
    else: # query_response_after_retract is None (exception in query_prolog)
        print(f"Query for '{query_term_after_retract}' FAILED (client-side error or connection issue).")

    # List again to confirm it's gone
    print("\nListing after retracting temporary_fact and querying:")
    try:
        response = requests.get(f"{PROLOG_SERVER_URL}/session/{SESSION_ID}/prolog/listing")
        response.raise_for_status()
        listing_data = response.json()
        if listing_data.get('success') and listing_data.get('listing'):
            print(f"Current Prolog KB Listing:\n{listing_data['listing']}")
        elif listing_data.get('success') and not listing_data.get('listing'):
             print(f"Current Prolog KB Listing of user-defined predicates is empty.")
        else:
            print("Could not get listing or listing was empty after retracting.")
    except requests.exceptions.RequestException as e:
        print(f"Error querying listing: {e}")

    print("\n--- Client script finished ---")
