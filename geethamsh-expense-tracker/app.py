from flask import Flask, render_template, request, jsonify
from database import Database
import google.genai as gemini_sdk  # Changes the namespace alias to avoid native package conflicts
from google.genai import types
import traceback
import json




app = Flask(__name__)
db = Database("expenses.db")

# Connecting application to gemini by providing api key.
client = gemini_sdk.Client(api_key="AIzaSyA3uuZQf_CLlaFRRyz0RhnAtssaKrivVrU")
MODEL_NAME = "gemini-2.5-flash"

print(" AI Expense Tracker STARTED (Conflict Resolution Client Mode)")


# ------------HOME------------

# Directing root URL to the main dashboard page.

@app.route("/")
def index():
    return render_template("index.html")


# ADD EXPENSE


@app.route("/api/add-expense", methods=["POST"])
def add_expense():
    try:
        data = request.json
        amount = float(data.get("amount", 0))
        description = data.get("description", "").strip()
        date = data.get("date")
        category = data.get("category", "auto")               # if category missing will use "auto" as category . 

        if category.lower() in ["auto", "", "none"]:
            category = categorize_expense(description)           # Automatically categorize expense based on description using AI engine.

        expense_id = db.add_expense(amount, description, category, date)     # Posting expense to DB.


       # SUCCESS RESPONSE - for Posting Data in DB

        return jsonify({
            "success": True,
            "message": f"Expense added successfully under: {category}",         
            "category": category,
            "id": expense_id
        })
    # Returning Error as a response if not able to post data in DB.
    except Exception as e:
        print("ADD EXPENSE ERROR:", traceback.format_exc())        
        return jsonify({"error": str(e)}), 500


# --------AI INSIGHTS--------


@app.route("/api/insights", methods=["GET"])
def get_insights():
    try:
        expenses = db.get_expenses()

        if len(expenses) < 2:
            return jsonify({
                "insight": "###  Not Enough Data Yet\nAdd at least **2-3 expenses** across your dashboard first so the AI can run a reliable pattern assessment! "
            })
        
        # Creating  Expenses list  for Prompt . 

        expense_text = ""
        for e in expenses[:30]:
            expense_text += f"- {e['date']} | {e['description']} | ${e['amount']} | {e['category']}\n"


 # Creating an  AI PROMPT for Gemini. 


        prompt = f"""
You are an expert personal finance coach. Review this user's transactional log data carefully.

Provide a highly polished dashboard summary using clean markdown:
1. **Spending Pattern**: (1-2 clear sentences assessing their current trajectory)
2. **Practical Money-Saving Tips**: (3 high-impact, context-aware bullet points based on their logs)
3. **Positive Financial Observation**: (1 encouraging highlight)

Expenses Log:
{expense_text}

Keep your tone professional, deeply encouraging, clear, and actionable. Use valid standard structural markdown tags only. Do not frame it inside any code blocks.
"""
        # Sending Prompt  To Gemini and getting response.

        response = client.models.generate_content(
            model=MODEL_NAME,
            contents=prompt,
        )
        insight = response.text.strip()

        return jsonify({"insight": insight})

    except Exception as e:
        print(" INSIGHTS GENERATION ERROR:\n", traceback.format_exc())
        return jsonify({
            "insight": f"###  AI Engine Connection Error\n\nUnable to fetch live insights. Details:\n`{str(e)}`\n\nPlease check your system terminal for server diagnostics."
        })


# Hybrid Ai Expense Categorization Function with  Keyword Routing and Gemini Fallback.


def categorize_expense(description: str) -> str:
    valid_categories = ["Food", "Transport", "Entertainment", "Shopping", "Health", "Bills", "Education", "Other"]
    desc_lower = description.lower().strip()

    # Matching Keywords in description .
    if any(word in desc_lower for word in ["pizza", "hut", "food", "lunch", "dinner", "breakfast", "restaurant", "cafe", "starbucks", "burger", "groceries", "snack", "meal", "kfc", "mcdonald"]):
        return "Food"
    if any(word in desc_lower for word in ["uber", "ola", "cab", "bus", "train", "metro", "fuel", "petrol", "auto", "rickshaw", "bike", "taxi", "transport"]):
        return "Transport"
    if any(word in desc_lower for word in ["movie", "netflix", "spotify", "game", "concert", "theatre", "cinema", "music", "subscription", "prime"]):
        return "Entertainment"
    if any(word in desc_lower for word in ["amazon", "flipkart", "shopping", "buy", "purchase", "clothes", "shoes", "online", "market", "zara"]):
        return "Shopping"
    if any(word in desc_lower for word in ["doctor", "medicine", "hospital", "gym", "pharmacy", "health", "medical", "dentist"]):
        return "Health"
    if any(word in desc_lower for word in ["bill", "electricity", "water", "rent", "internet", "mobile recharge", "gas", "wifi", "telecom"]):
        return "Bills"
    if any(word in desc_lower for word in ["course", "book", "school", "college", "fee", "tuition", "education", "class", "udemy"]):
        return "Education"

    # Gemini Fallback promptfor categorization.
     
    try:
        prompt = f"""
Analyze the purchase description item and match it to exactly ONE category from this exact list:
[Food, Transport, Entertainment, Shopping, Health, Bills, Education, Other]

Expense Item: "{description}"
"""
        response = client.models.generate_content(
            model=MODEL_NAME,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema={
                    "type": "OBJECT",
                    "properties": {
                        "category": {"type": "STRING"}
                    },
                    "required": ["category"]
                },
                temperature=0.0
            )
        )
        
        result = json.loads(response.text.strip())
        category = result.get("category", "Other").strip().title()

        if category in valid_categories:
            print(f"✨ Gemini Classified '{description}' → {category}")
            return category
    except Exception as e:
        print("Gemini Classification Parsing Error:", e)

    print(f" Defaulted to fallback category 'Other' for: {description}")
    return "Other"


# OTHER SYSTEM DATA ROUTES

# -------Get All Expenses API -------

@app.route("/api/expenses", methods=["GET"])
def get_expenses():
    try:
        month = request.args.get("month", None)
        category = request.args.get("category", None)
        return jsonify({"expenses": db.get_expenses(month=month, category=category)})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    
# -------Summarise Expenses API-------

@app.route("/api/summary", methods=["GET"])
def get_summary():
    try:
        return jsonify(db.get_summary())
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    
    # -------DELETE EXPENSE API------

@app.route("/api/expense/<int:expense_id>", methods=["DELETE"])
def delete_expense(expense_id):
    try:
        db.delete_expense(expense_id)
        return jsonify({"success": True, "message": "Transaction cleared successfully"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

if __name__ == "__main__":
    app.run(debug=True, host="0.0.0.0", port=5000)