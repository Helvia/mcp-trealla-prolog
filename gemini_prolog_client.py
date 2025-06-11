# Copyright (c) 2025 Helvia.ai
# This software is licensed under the MIT License.
# See the LICENSE file for details.

import requests
import json
import uuid
import os
import google.generativeai as genai
import textwrap

# --- Session Configuration ---
SESSION_ID = str(uuid.uuid4())
print(f"Python client using Session ID: {SESSION_ID}")

# --- Configuration ---
PROLOG_SERVER_URL = "http://localhost:3000"

# Configure Gemini API Key
try:
    GEMINI_API_KEY = os.environ["GEMINI_API_KEY"]
    genai.configure(api_key=GEMINI_API_KEY)
except KeyError:
    print("Error: GEMINI_API_KEY environment variable not set.")
    print("Please set it before running the script, e.g., export GEMINI_API_KEY='your_key_here'")
    exit(1)
except Exception as e:
    print(f"Error configuring Gemini API: {e}")
    exit(1)

# Initialize Gemini Model
# You might want to choose a specific model version if needed.
# For text-based tasks, 'gemini-pro' is a common choice.
gemini_model = genai.GenerativeModel('gemini-2.5-flash-preview-05-20')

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

def execute_prolog_query(query: str):
    """Sends a query to the Prolog server and returns the answers."""
    endpoint = f"{PROLOG_SERVER_URL}/session/{SESSION_ID}/prolog/query"
    payload = {"query": query}
    try:
        response = requests.post(endpoint, json=payload)
        response.raise_for_status()
        result = response.json()
        # print(f"Query response (inside execute_prolog_query, before return): Type={type(result)}, Value={result}") # Kept for debugging if needed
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

def list_prolog_kb(session_id: str):
    """Retrieves and prints the current knowledge base listing for the session."""
    print(f"\n[Client Action] Attempting to list KB for session {session_id}")
    endpoint = f"{PROLOG_SERVER_URL}/session/{session_id}/prolog/listing"
    try:
        response = requests.get(endpoint)
        response.raise_for_status()
        listing_data = response.json()
        print(f"[Server Response] Listing data: {listing_data}")
        if listing_data.get('success'):
            current_listing = listing_data.get('listing', '')
            if current_listing:
                print(f"--- Current Prolog KB (Session: {session_id}) ---")
                print(current_listing)
                print("-------------------------------------------")
            else:
                print(f"--- Prolog KB is empty or contains no user-defined clauses (Session: {session_id}) ---")
            return current_listing # Return the listing string for further processing
        else:
            print(f"[Server Error] Failed to get listing: {listing_data.get('message', 'Unknown error')}")
            return None
    except requests.exceptions.RequestException as e:
        print(f"[Client Error] Error querying listing: {e}")
        if e.response is not None:
            print(f"[Server Response] Raw error: {e.response.text}")
        return None

# Placeholder for parsing listing - we will implement this later
def parse_listing_for_retraction(listing_string: str) -> list:
    """
    Parses the raw listing string into a list of individual clauses
    suitable for retraction. This is a simplified parser.
    """
    if not listing_string:
        return []
    
    clauses = []
    # A very basic attempt to split clauses. Prolog syntax can be complex.
    # This handles simple facts and rules ending with a period.
    # It might struggle with multi-line rules or comments within clauses.
    potential_clauses = listing_string.strip().split('\n')
    current_clause = ""
    for line in potential_clauses:
        line = line.strip()
        if not line: # Skip empty lines that might result from split
            continue
        # Skip comments or other non-clause lines if possible (basic check)
        if line.startswith('%') or line.startswith('/*') or line.startswith(':- system:'):
            continue

        current_clause += line + " " # Add space in case of multi-line clauses (basic handling)
        if line.endswith('.'):
            # Clause ended, add it to the list
            # The server's retract endpoint expects the clause term itself, often without the trailing period.
            # However, our server's retract logic is designed to handle the period correctly.
            # For now, let's keep the period, as the server will normalize.
            clauses.append(current_clause.strip())
            current_clause = "" # Reset for next clause
            
    # If there's a leftover part of a clause (e.g. didn't end with a period but not empty)
    # This is less likely with typical `listing.` output but good to be aware of.
    # For now, we only take clauses that were clearly terminated by a period on their line.
    # if current_clause.strip():
    #     clauses.append(current_clause.strip()) # Or add a period: current_clause.strip() + "."

    # Filter out any empty strings that might have resulted from processing
    # Also filter out system predicates that might slip through
    final_clauses = []
    for c in clauses:
        if c and not c.startswith(":- system:") and not c.startswith(":- initialization") and not c.startswith(":- thread_local") and not c.startswith(":- dynamic"):
            # Further check: ensure it looks like a user-defined clause
            # This is heuristic, e.g. avoid retracting 'true.' or 'fail.' if they appear
            if c.lower() not in ["true.", "fail."]:
                 final_clauses.append(c)
    return final_clauses

def get_instruction_from_gemini(user_message: str, session_id: str):
    """
    Simulates Gemini processing the user message and deciding actions.
    Returns a dictionary like:
    {'action': 'assert', 'data': ['clause1.', 'clause2.']}
    {'action': 'retract_all', 'data': None}
    {'action': 'query', 'data': 'query_string.'} # For future use
    {'action': 'error', 'data': 'error message'}
    """
    print(f"\n[Gemini Client] Sending to Gemini: \"{user_message}\"")

    # System prompt instructing Gemini
    # This prompt needs careful crafting and iteration.
    system_prompt = textwrap.dedent("""
    You are an intelligent assistant that translates user messages into actions for an MCP Prolog server. 
    Your goal is to help the user manage a Prolog knowledge base.
    You must respond in JSON format only.

    Available actions are:
    1. 'assert': When the user wants to add facts or rules to the Prolog knowledge base.
       - The user's message should be converted into one or more valid Prolog clauses.
       - Each clause must end with a period (.).
       - Output format: {"action": "assert", "clauses": ["clause1.", "clause2.", ...]}
    
    2. 'retract': When the user wants to remove specific facts or rules from the Prolog knowledge base.
       - The user's message should be converted into one or more valid Prolog clauses to be retracted.
       - Each clause must end with a period (.).
       - For example, if the user says "remove the fact that John likes Mary", you should generate: {"action": "retract", "clauses": ["likes(john, mary)."]}
       - If the user says "remove all facts about John liking someone", you could generate: {"action": "retract", "clauses": ["likes(john, _)."]}
       - If the user says "remove any rule where X is a parent of Y if Z", you could generate: {"action": "retract", "clauses": ["parent(X,Y) :- _."]} (Note: Be careful with retracting non-ground rules. The server supports retracting specific instances. If unsure, ask for clarification or retract a more specific version if possible.)
       - If the user says "retract all facts where someone likes steve", you should generate: {"action": "retract", "clauses": ["likes(X, steve)."]}
       - If the user says "remove all 'knows' and 'parent_of' relationships for 'susan'", you should generate: {"action": "retract", "clauses": ["knows(X, susan).", "knows(susan, Y).", "parent_of(X, susan).", "parent_of(susan, Z)."]}
       - Output format: {"action": "retract", "clauses": ["clause_to_remove1.", "clause_to_remove2.", ...]}

    3. 'retract_all': When the user explicitly asks to clear or retract ALL clauses from the knowledge base.
       - This is for a complete wipe. For specific removals, use the 'retract' action.
       - Output format: {"action": "retract_all"}

    4. 'list_kb': When the user asks to see the current state of the knowledge base or list its contents.
       - Output format: {"action": "list_kb"}

    5. 'query': (Currently, the client primarily supports assert, retract, list. For queries, you can identify it's a query, but the client might not fully execute complex queries yet. You can still format it as a query action.)
       When the user asks a question that should be answered by querying the Prolog KB.
       - Convert the natural language question into a Prolog query string (ending with a period).
       - Output format: {"action": "query", "query_string": "prolog_query(X)."}

    6. 'error': If you cannot understand the user's request or cannot map it to one of the above actions.
       - Output format: {"action": "error", "message": "Your explanation here."}

    Examples of user messages and your expected JSON output:
    User: "John is the father of Mary."
    JSON: {"action": "assert", "clauses": ["father(john, mary)."]}

    User: "All men are mortal. Socrates is a man."
    JSON: {"action": "assert", "clauses": ["mortal(X) :- man(X).", "man(socrates)."]}

    User: "Remove the fact that John is the father of Mary."
    JSON: {"action": "retract", "clauses": ["father(john, mary)."]}

    User: "Delete everything about who John is the father of."
    JSON: {"action": "retract", "clauses": ["father(john, _)."]}
    
    User: "Clear everything."
    JSON: {"action": "retract_all"}

    User: "Show me the KB."
    JSON: {"action": "list_kb"}

    User: "Who is the father of Mary?"
    JSON: {"action": "query", "query_string": "father(X, mary)."}

    User: "Purple elephants sing songs."
    JSON: {"action": "assert", "clauses": ["sings(elephant) :- color(elephant, purple), type(elephant, song)." ]} (This is just an example of a more complex assertion, actual Prolog might vary)

    User: "What is the meaning of life?"
    JSON: {"action": "error", "message": "I can only process requests related to managing a Prolog knowledge base."}

    Important: Ensure all Prolog clauses you generate are syntactically correct and terminate with a period.
    If the user's request is ambiguous for assertion, ask for clarification or return an error.
    Do not add any text outside the JSON structure in your response.
    """)

    full_prompt = f"{system_prompt}\n\nUser message: {user_message}\nJSON response:"

    try:
        response = gemini_model.generate_content(full_prompt)
        # It's good practice to check if the response has parts and text
        if response.parts:
            gemini_output_text = response.text.strip()
            print(f"[Gemini Raw Response]:\n{gemini_output_text}")
            
            # Attempt to parse the JSON from Gemini's response
            # Gemini might sometimes include markdown ```json ... ``` around the JSON.
            if gemini_output_text.startswith("```json"):
                gemini_output_text = gemini_output_text[7:] # Remove ```json
            if gemini_output_text.endswith("```"):
                gemini_output_text = gemini_output_text[:-3] # Remove ```
            gemini_output_text = gemini_output_text.strip()

            parsed_response = json.loads(gemini_output_text)
            return parsed_response
        else:
            print("[Gemini Client] Error: Gemini response was empty or malformed.")
            return {'action': 'error', 'data': 'Gemini response was empty.'}

    except json.JSONDecodeError as e:
        print(f"[Gemini Client] Error: Could not decode JSON from Gemini: {e}")
        print(f"[Gemini Raw Output that failed parsing]:\n{gemini_output_text}")
        return {'action': 'error', 'data': f'Failed to parse Gemini JSON response: {gemini_output_text}'}
    except Exception as e:
        print(f"[Gemini Client] Error during Gemini API call: {e}")
        # Check for specific Gemini API errors if the SDK provides them
        # For example, if hasattr(e, 'response') and e.response.prompt_feedback:
        #     print(f"Prompt Feedback: {e.response.prompt_feedback}")
        return {'action': 'error', 'data': f'Gemini API error: {str(e)}'}

# --- Main Execution Example ---
if __name__ == "__main__":
    print("--- Interactive MCP Prolog Client (with Gemini Simulation) ---")
    print(f"Using Session ID: {SESSION_ID}")
    print("Type 'retract all' to clear the knowledge base for this session.")
    print("Type 'list kb' to show the current knowledge base for this session.")
    print("Type 'quit' to exit.")

    while True:
        user_input = input("\nYour message > ").strip()

        if user_input.lower() == 'quit':
            print("[Client] Exiting client.")
            break

        if not user_input:
            continue

        gemini_action = get_instruction_from_gemini(user_input, SESSION_ID)
        action_type = gemini_action.get('action')
        
        if action_type == 'assert':
            clauses = gemini_action.get('clauses')
            print(f"[Client Debug] Gemini instruction: {action_type}, Clauses: {clauses}")
            if clauses and isinstance(clauses, list):
                for clause in clauses:
                    print(f"[Client Action] Asserting: {clause}")
                    assert_result = assert_prolog_clause(clause)
                    # The assert_prolog_clause function already prints the response
            else:
                print(f"[Client Warning] Gemini returned 'assert' but no 'clauses' array or invalid data: {clauses}")
        
        elif action_type == 'retract_all':
            print(f"[Client Action] Attempting to retract all clauses for session {SESSION_ID}...")
            current_kb_listing_str = list_prolog_kb(SESSION_ID)
            if current_kb_listing_str is not None: 
                clauses_to_retract = parse_listing_for_retraction(current_kb_listing_str)
                if not clauses_to_retract:
                    print("[Client Info] Knowledge base is already empty or no retractable clauses found in listing.")
                else:
                    print(f"[Client Debug] Parsed clauses for retraction: {clauses_to_retract}")
                    for i, clause_str in enumerate(clauses_to_retract):
                        clause_for_retract_call = clause_str
                        if clause_for_retract_call.endswith('.'):
                           clause_for_retract_call = clause_for_retract_call[:-1]

                        print(f"[Client Action] Retracting ({i+1}/{len(clauses_to_retract)}): {clause_for_retract_call}")
                        retract_result = retract_prolog_clause(clause_for_retract_call)
                        if retract_result and retract_result.get('success'):
                            print(f"[Client Info] Successfully retracted: {clause_for_retract_call}")
                        elif retract_result: 
                            print(f"[Client Warning] Failed to retract {clause_for_retract_call}: {retract_result.get('message')}")
                        else: 
                            print(f"[Client Error] Error during retraction of {clause_for_retract_call}.")
                    print("[Client Action] Finished attempt to retract all clauses.")
            else:
                print("[Client Error] Could not retrieve KB listing to perform retract all.")
        
        elif action_type == 'retract':
            clauses_to_retract = gemini_action.get('clauses')
            print(f"[Client Debug] Gemini instruction: {action_type}, Clauses to retract: {clauses_to_retract}")
            if clauses_to_retract and isinstance(clauses_to_retract, list):
                for clause in clauses_to_retract:
                    # As per memory a1d3bcc2-5fd9-40be-80ef-ba84eb9292ba, the server's /retract endpoint
                    # expects the clause without a trailing period (e.g., 'father(john,mary)').
                    clause_for_retraction = clause.rstrip('.') 
                    print(f"[Client Action] Retracting: {clause_for_retraction}")
                    retract_result = retract_prolog_clause(clause_for_retraction)
                    # retract_prolog_clause function prints details
            else:
                print(f"[Client Warning] Gemini returned 'retract' but no 'clauses' array or invalid data: {clauses_to_retract}")
        
        elif action_type == 'list_kb':
            list_prolog_kb(SESSION_ID)

        elif action_type == 'error':
            error_message = gemini_action.get('message')
            print(f"[Client Debug] Gemini instruction: {action_type}, Message: {error_message}")
            print(f"[Client Info] Gemini error message: {error_message}")
        
        elif action_type == 'query':
            query_string = gemini_action.get('query_string')
            print(f"[Client Debug] Gemini instruction: {action_type}, Query: {query_string}")
            if query_string:
                print(f"[Client Action] Executing query: {query_string}")
                query_result = execute_prolog_query(query_string) # Use the renamed function
                if query_result and query_result.get('success'):
                    answers = query_result.get('answers', [])
                    if not answers: # Handles empty list for no solutions
                        print("[Client Info] Query successful, but no solutions found.")
                    elif answers == [{}]: # Handles [{}] for successful ground queries
                        print("[Client Info] Query successful (true).")
                    else:
                        print("[Client Info] Query solutions:")
                        for ans_set in answers:
                            print(f"  {ans_set}")
                elif query_result: # Query failed but server gave a response
                    print(f"[Client Warning] Query failed: {query_result.get('message', 'No specific message from server.')}")
                else: # No response from server (network error, etc.)
                    print("[Client Error] Failed to execute query due to communication error.")
            else:
                print(f"[Client Warning] Gemini returned 'query' but no 'query_string' or invalid data.")
        
        else:
            print(f"[Client Warning] Unknown action from Gemini: {action_type}")

    print("\n--- Client script finished ---")
