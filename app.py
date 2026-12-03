import sqlite3
from datetime import datetime
import os
import time
import re
import random
import requests

from flask import Flask, render_template, jsonify, request
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)

# ---------------- GEMINI CONFIGURATION ----------------

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
GEMINI_MODEL = "gemini-3.5-flash-lite"

GEMINI_URL = (
    f"https://generativelanguage.googleapis.com/v1beta/"
    f"models/{GEMINI_MODEL}:generateContent"
)

# ---------------- DEMO SENSOR DATA ----------------
def init_database():
    conn = sqlite3.connect("cold_storage.db")

    conn.execute("""
        CREATE TABLE IF NOT EXISTS sensor_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            temperature REAL,
            humidity REAL,
            location TEXT,
            recorded_at TEXT
        )
    """)

    conn.commit()
    conn.close()


def save_sensor_reading():
    conn = sqlite3.connect("cold_storage.db")

    conn.execute("""
        INSERT INTO sensor_history
        (temperature, humidity, location, recorded_at)
        VALUES (?, ?, ?, ?)
    """, (
        sensor_data["temperature"],
        sensor_data["humidity"],
        sensor_data["location"],
        datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    ))

    conn.commit()
    conn.close()
# These are simulated readings, not real ESP32 sensor readings.
sensor_data = {
    "temperature": 10.0,
    "humidity": 82.0,
    "vehicle": "Demo Vehicle",
    "location": "Sangli, Maharashtra",
    "status": "Online"
}

# ---------------- HOME PAGE ----------------

@app.route("/")
def home():
    return render_template("index.html")


# ---------------- SENSOR STATUS ----------------

@app.route("/api/status")
def get_status():
    return jsonify(sensor_data)


# ---------------- FARMER ALERTS ----------------

@app.route("/api/alerts")
def get_alerts():
    temperature = sensor_data["temperature"]
    humidity = sensor_data["humidity"]

    alerts = []

    if temperature > 8:
        alerts.append({
            "type": "danger",
            "message": (
                f"High Temperature Warning! "
                f"Current temperature is {temperature}°C."
            )
        })

    elif temperature < 0:
        alerts.append({
            "type": "danger",
            "message": (
                f"Freezing Warning! "
                f"Current temperature is {temperature}°C."
            )
        })

    if humidity > 90:
        alerts.append({
            "type": "warning",
            "message": (
                f"High Humidity Warning! "
                f"Current humidity is {humidity}%."
            )
        })

    elif humidity < 30:
        alerts.append({
            "type": "warning",
            "message": (
                f"Low Humidity Warning! "
                f"Current humidity is {humidity}%."
            )
        })

    if not alerts:
        alerts.append({
            "type": "normal",
            "message": "Storage conditions are within the demo limits."
        })

    return jsonify({
        "temperature": temperature,
        "humidity": humidity,
        "alerts": alerts
    })


# ---------------- GEMINI AI FUNCTION ----------------

def ask_gemini(prompt):

    if not GEMINI_API_KEY:
        return None, "Gemini API key is missing. Check your .env file."

    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": GEMINI_API_KEY
    }

    payload = {
        "contents": [
            {
                "parts": [
                    {
                        "text": prompt
                    }
                ]
            }
        ],
        "generationConfig": {
            "temperature": 0.4,
            "maxOutputTokens": 800
        }
    }

    for attempt in range(5):

        try:
            response = requests.post(
                GEMINI_URL,
                headers=headers,
                json=payload,
                timeout=(10, 90)
            )

            if response.status_code == 200:
                result = response.json()

                answer = (
                    result["candidates"][0]
                    ["content"]["parts"][0]["text"]
                )

                # Remove unwanted Markdown formatting
                answer = re.sub(
                    r"\*\*(.*?)\*\*",
                    r"\1",
                    answer
                )

                answer = re.sub(
                    r"\*(.*?)\*",
                    r"\1",
                    answer
                )

                answer = re.sub(
                    r"^#+\s*",
                    "",
                    answer,
                    flags=re.MULTILINE
                )

                answer = answer.replace("`", "")

                return answer.strip(), None

            # Retry temporary server and rate-limit errors
            if response.status_code in [
                408, 429, 500, 502, 503, 504
            ]:
                if attempt < 4:
                    wait_time = (
                        min(2 ** (attempt + 1), 16)
                        + random.uniform(0, 1)
                    )

                    print(
                        f"Gemini temporarily unavailable. "
                        f"Retrying in {wait_time:.1f} seconds..."
                    )

                    time.sleep(wait_time)
                    continue

            error_message = (
                f"Gemini API error: HTTP {response.status_code}"
            )

            print(error_message)
            print(response.text[:500])

            return None, error_message

        except requests.exceptions.Timeout:
            if attempt < 4:
                time.sleep(2 ** (attempt + 1))
                continue

            return None, "Gemini request timed out."

        except requests.exceptions.RequestException as error:
            if attempt < 4:
                time.sleep(2 ** (attempt + 1))
                continue

            return None, str(error)

        except (KeyError, IndexError, TypeError):
            return None, "Gemini returned an unexpected response."

    return None, "Gemini service is temporarily unavailable."


# ---------------- AI FARMER ASSISTANT ----------------

@app.route("/api/ask", methods=["POST"])
def ask_question():

    data = request.get_json(silent=True) or {}

    question = data.get("question", "").strip()
    language = data.get("language", "English")

    if not question:
        return jsonify({
            "answer": "Please enter or speak your question.",
            "fallback": True
        })

    prompt = f"""
    You are an AI agricultural assistant for a solar-powered
    smart cold-storage transportation system.

    Answer the farmer's question in {language}.

    Use simple language and short sentences.

    Give practical guidance about fruits, vegetables,
    flowers, storage temperature, humidity and transportation.

    Do not use Markdown formatting, asterisks or decorative stars.

    If the question is about a particular crop, give crop-specific
    advice. Do not assume that one temperature is suitable for
    every crop.

    Farmer's question: {question}
    """

    answer, error = ask_gemini(prompt)

    if error:
        print("AI Assistant:", error)

        return jsonify({
            "answer": (
                "AI service is temporarily unavailable. "
                "Please check your internet connection "
                "and try again."
            ),
            "fallback": True
        })

    return jsonify({
        "answer": answer,
        "fallback": False
    })


# ---------------- SPOILAGE RISK ANALYSIS ----------------


@app.route("/api/spoilage-risk", methods=["POST"])
def spoilage_risk():

    data = request.get_json(silent=True) or {}

    produce = data.get("produce", "Unknown produce")
    temperature = data.get("temperature", sensor_data["temperature"])
    humidity = data.get("humidity", sensor_data["humidity"])
    duration = data.get("duration", 24)

    prompt = f"""
    You are an agricultural storage assistant.

    Selected produce: {produce}
    Temperature: {temperature} degree Celsius
    Humidity: {humidity} percent
    Storage duration: {duration} hours

    Analyze the possible storage and spoilage risk.

    Include:
    1. Possible risk level: Low, Moderate or High.
    2. Why this risk may occur.
    3. Possible quality changes.
    4. Practical storage precautions.
    5. Suggestions to reduce spoilage.

    Important:
    - This is an AI estimate, not a laboratory measurement.
    - Do not claim to detect actual spoilage.
    - Consider that storage requirements vary by produce.
    - Use simple English.
    - Do not use Markdown formatting or asterisks.
    """

    answer, error = ask_gemini(prompt)

    if error:
        return jsonify({
            "analysis": "AI analysis temporarily unavailable. Please try again later.",
            "fallback": True
        })

    return jsonify({
        "analysis": answer,
        "fallback": False
    })


# ---------------- GPS LOCATION ----------------

@app.route("/api/location")
def get_location():

    return jsonify({
        "latitude": 16.8524,
        "longitude": 74.5815,
        "location": "Sangli, Maharashtra",
        "note": "Demo GPS coordinates"
    })


# ---------------- STORAGE RECOMMENDATION ----------------


@app.route("/api/recommendation", methods=["POST"])
def get_recommendation():

    data = request.get_json(silent=True) or {}

    produce = data.get("produce", "Mixed fruits and vegetables")

    temperature = sensor_data["temperature"]
    humidity = sensor_data["humidity"]

    prompt = f"""
    You are an agricultural cold-storage assistant.

    Selected produce: {produce}

    Current demo storage readings:
    Temperature: {temperature} degree Celsius
    Humidity: {humidity} percent

    Give a simple and useful recommendation for this
    specific produce.

    Include:
    1. Suitable storage temperature range.
    2. Suitable humidity range.
    3. Whether the current readings need attention.
    4. Practical storage precautions.
    5. Tips to reduce spoilage.

    Important:
    - Explain that recommendations can vary by variety,
      maturity and storage duration.
    - Do not assume one temperature suits all produce.
    - Do not invent exact scientific values.
    - Use simple English.
    - Do not use Markdown formatting or asterisks.
    """

    answer, error = ask_gemini(prompt)

    if error:
        return jsonify({
            "recommendation": (
                "AI recommendations are temporarily unavailable. "
                "Please try again later."
            ),
            "fallback": True
        })

    return jsonify({
        "recommendation": answer,
        "fallback": False
    })



# ---------------- TEST TEMPERATURE ----------------

@app.route("/api/test-temperature", methods=["POST"])
def test_temperature():

    data = request.get_json(silent=True) or {}

    temperature = data.get("temperature")

    if temperature is None:
        return jsonify({
            "error": "Temperature value is required."
        }), 400

    try:
        temperature = float(temperature)
    except (ValueError, TypeError):
        return jsonify({
            "error": "Temperature must be a number."
        }), 400

    sensor_data["temperature"] = temperature

    return jsonify({
        "message": "Demo temperature updated successfully.",
        "temperature": temperature
    })
@app.route("/api/test-humidity", methods=["POST"])
def test_humidity():
    data = request.get_json()
    humidity = float(data.get("humidity", 82))

    sensor_data["humidity"] = humidity

    return jsonify({
        "message": "Humidity updated successfully",
        "humidity": sensor_data["humidity"]
    })
init_database()

@app.route("/api/save-reading", methods=["POST"])
def save_reading_api():
    try:
        save_sensor_reading()

        return jsonify({
            "message": "Reading saved successfully",
            "success": True
        })

    except Exception as error:
        return jsonify({
            "message": str(error),
            "success": False
        }), 500


@app.route("/api/history", methods=["GET"])
def get_sensor_history():
    conn = sqlite3.connect("cold_storage.db")
    conn.row_factory = sqlite3.Row

    rows = conn.execute("""
        SELECT temperature, humidity, location, recorded_at
        FROM sensor_history
        ORDER BY id DESC
        LIMIT 100
    """).fetchall()

    conn.close()

    return jsonify({
        "history": [dict(row) for row in rows]
    })

# ---------------- RUN APPLICATION ----------------

if __name__ == "__main__":
    app.run(debug=True)
