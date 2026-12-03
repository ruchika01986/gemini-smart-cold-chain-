let lastAnnouncedAlert = "";
let voiceEnabled = false;
async function loadStatus() {
    try {
        const response = await fetch("/api/status");
        const data = await response.json();

        document.getElementById("temperature").textContent =
            data.temperature + " °C";

        document.getElementById("humidity").textContent =
            data.humidity + " %";

        document.getElementById("vehicle").textContent =
            data.vehicle;

        document.getElementById("location").textContent =
            data.location;

    } catch (error) {
        console.error("Dashboard error:", error);
    }
}

async function askGemini() {
    const question = document.getElementById("question").value;
    const answer = document.getElementById("answer");

    if (!question.trim()) {
        answer.textContent = "Please enter your question.";
        return;
    }

    answer.textContent = "Gemini AI is thinking...";

    try {
        const response = await fetch("/api/ask", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ question })
        });

        const data = await response.json();
        answer.textContent = data.answer;

    } catch (error) {
        answer.textContent = "Unable to connect to the server.";
    }
}

loadStatus();


async function predictSpoilageRisk() {
    const resultBox = document.getElementById("spoilage-result");

    const produce = document.getElementById("produce").value;
    const temperature = document.getElementById("risk-temperature").value;
    const humidity = document.getElementById("risk-humidity").value;
    const duration = document.getElementById("duration").value;

    if (temperature === "" || humidity === "" || duration === "") {
        resultBox.textContent = "Please enter all readings.";
        return;
    }

    resultBox.textContent = "Analyzing with Gemini AI...";

    try {
        const response = await fetch("/api/spoilage-risk", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                produce,
                temperature,
                humidity,
                duration
            })
        });

        const rawText = await response.text();

        let data;

        try {
            data = JSON.parse(rawText);
        } catch {
            console.error("Server returned HTML or invalid JSON:", rawText);
            throw new Error(
                "Flask returned an HTML page. Check the API route and terminal."
            );
        }

        if (!response.ok) {
            throw new Error(data.error || "Server error: " + response.status);
        }

        resultBox.textContent = data.analysis || "No AI response received.";

    } catch (error) {
        console.error(error);
        resultBox.textContent = "Error: " + error.message;
    }
}

async function updateDashboard() {
    try {
        const response = await fetch("/api/status");

        if (!response.ok) {
            throw new Error("Could not load sensor data");
        }

        const data = await response.json();

        const temperatureElement = document.getElementById("temperature");
        const humidityElement = document.getElementById("humidity");
        const locationElement = document.getElementById("location");
        const vehicleElement = document.getElementById("vehicle");

        if (temperatureElement) {
            temperatureElement.textContent = data.temperature + " °C";
        }

        if (humidityElement) {
            humidityElement.textContent = data.humidity + " %";
        }

        if (locationElement) {
            locationElement.textContent = data.location;
        }

        if (vehicleElement) {
            vehicleElement.textContent = data.vehicle;
        }

    } catch (error) {
        console.error("Dashboard error:", error);
    }
}

updateDashboard();
setInterval(updateDashboard, 5000);

let vehicleMap;
let vehicleMarker;

async function updateGPS() {
    try {
        const response = await fetch("/api/location");

        if (!response.ok) {
            throw new Error("Unable to get GPS location");
        }

        const data = await response.json();

        const position = [
            data.latitude,
            data.longitude
        ];

        if (!vehicleMap) {
            vehicleMap = L.map("map").setView(position, 13);

            L.tileLayer(
                "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
                {
                    attribution: "&copy; OpenStreetMap contributors"
                }
            ).addTo(vehicleMap);

            vehicleMarker = L.marker(position)
                .addTo(vehicleMap)
                .bindPopup(data.vehicle)
                .openPopup();

        } else {
            vehicleMarker.setLatLng(position);
            vehicleMap.setView(position);
        }

        document.getElementById("gps-location").textContent =
            data.location;

    } catch (error) {
        console.error("GPS error:", error);
        document.getElementById("gps-location").textContent =
            "Unable to load vehicle location.";
    }
}

updateGPS();
setInterval(updateGPS, 10000);

async function getStorageRecommendation() {
    const produce = document.getElementById("recommend-produce").value;
    const result = document.getElementById("recommendation-result");

    result.textContent = "Generating recommendation...";

    try {
        const response = await fetch("/api/recommendation", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ produce: produce })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Unable to get recommendation.");
        }

        result.textContent = data.recommendation;

    } catch (error) {
        result.textContent = "Error: " + error.message;
    }
}

let recognition;
let lastAIAnswer = "";

function startVoiceChat() {
    const status = document.getElementById("voice-status");
    const language = document.getElementById("chat-language").value;

    const SpeechRecognition =
        window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
        status.textContent =
            "Voice recognition is not supported. Please use Google Chrome.";
        return;
    }

    recognition = new SpeechRecognition();

    recognition.lang =
        language === "Marathi" ? "mr-IN" :
        language === "Hinglish" ? "hi-IN" : "en-IN";

    recognition.continuous = false;
    recognition.interimResults = false;

    status.textContent = "Listening... Speak now.";

    recognition.onresult = function(event) {
        const question = event.results[0][0].transcript;

        document.getElementById("chat-question").textContent = question;

        status.textContent = "You asked: " + question;

        askFarmerAssistant(question);
    };

    recognition.onerror = function(event) {
        status.textContent = "Voice error: " + event.error;
    };

    recognition.onend = function() {
        console.log("Voice recognition ended.");
    };

    recognition.start();
}


async function askFarmerAssistant(spokenQuestion = null) {
    const language = document.getElementById("chat-language").value;
    const answerBox = document.getElementById("chat-answer");
    const status = document.getElementById("voice-status");

    const question = spokenQuestion ||
        document.getElementById("chat-question").value.trim();

    if (!question) {
        status.textContent = "Please speak your question first.";
        return;
    }

    status.textContent = "AI is thinking...";
    answerBox.textContent = "Preparing your answer...";

    try {
        const response = await fetch("/api/ask", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                question: question,
                language: language
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "AI response failed.");
        }

        lastAIAnswer = data.answer;

        answerBox.textContent = lastAIAnswer;
        status.textContent = "Answer ready. Speaking now...";

        speakAnswer();

    } catch (error) {
        console.error("Chatbot error:", error);
        answerBox.textContent = "Error: " + error.message;
        status.textContent = "Could not get an AI answer.";
    }
}



async function checkFarmerAlerts() {
    const alertBox = document.getElementById("alert-result");

    if (!alertBox) return;

    try {
        const response = await fetch("/api/alerts");

        if (!response.ok) {
            throw new Error("Alert API failed");
        }

        const data = await response.json();

        alertBox.innerHTML = "";

        if (!data.alerts || data.alerts.length === 0) {
            alertBox.textContent = "No alerts available.";
            return;
        }

        data.alerts.forEach(alert => {
            const p = document.createElement("p");
            p.textContent = alert.message;

            if (alert.type === "danger") {
                p.style.color = "red";
                p.style.fontWeight = "bold";
            } else if (alert.type === "warning") {
                p.style.color = "orange";
                p.style.fontWeight = "bold";
            } else {
                p.style.color = "green";
            }

            alertBox.appendChild(p);
        });

        const warningMessages = data.alerts
            .filter(alert =>
                alert.type === "danger" || alert.type === "warning"
            )
            .map(alert => alert.message);

        const currentAlert = warningMessages.join(" ");

        if (currentAlert && currentAlert !== lastAnnouncedAlert) {
            speakFarmerAlert(currentAlert);
        }

        if (!currentAlert) {
            lastAnnouncedAlert = "";
        }

    } catch (error) {
        console.error("Alert error:", error);
        alertBox.textContent = "Unable to load alerts.";
    }
}

function speakFarmerAlert(message) {
    if (!voiceEnabled || !("speechSynthesis" in window)) {
        return;
    }

    window.speechSynthesis.cancel();

    lastAnnouncedAlert = message;

    const speech = new SpeechSynthesisUtterance(message);
    speech.lang = "en-IN";
    speech.rate = 0.9;
    speech.volume = 1;

    window.speechSynthesis.speak(speech);
}

function testFarmerVoice() {
    voiceEnabled = true;

    speakFarmerAlert(
        "Voice alerts enabled. You will hear important storage warnings."
    );

    const status = document.getElementById("voice-status");

    if (status) {
        status.textContent = "Automatic voice alerts are enabled.";
    }
}

checkFarmerAlerts();
setInterval(checkFarmerAlerts, 5000);

async function saveReadingAutomatically() {
    try {
        const response = await fetch("/api/save-reading", {
            method: "POST"
        });

        if (!response.ok) {
            throw new Error("Unable to save sensor reading");
        }

        console.log("Sensor reading saved successfully.");

        loadSensorHistory();

    } catch (error) {
        console.error("Data logging error:", error);
    }
}


async function loadSensorHistory() {
    const table = document.getElementById("history-table");

    if (!table) return;

    try {
        const response = await fetch("/api/history");

        if (!response.ok) {
            throw new Error("Unable to load history");
        }

        const data = await response.json();

        table.innerHTML = "";
        if (!data.history || data.history.length === 0) {

    table.innerHTML =
        '<tr><td colspan="4">No readings recorded yet.</td></tr>';

    if (sensorChart) {
        sensorChart.destroy();
        sensorChart = null;
    }

    return;
}

        data.history.forEach(record => {
            const row = document.createElement("tr");

            [
                record.temperature + " °C",
                record.humidity + " %",
                record.location,
                record.recorded_at
            ].forEach(value => {
                const cell = document.createElement("td");
                cell.textContent = value;
                row.appendChild(cell);
            });

            table.appendChild(row);
        });
        displaySensorChart(data.history);

        document.getElementById("history-temperature").textContent =
            data.history[0].temperature + " °C";

        document.getElementById("history-humidity").textContent =
            data.history[0].humidity + " %";

    } catch (error) {
        console.error("History error:", error);
        table.innerHTML =
            '<tr><td colspan="4">Unable to load history.</td></tr>';
    }
}


// Start automatic data logging
saveReadingAutomatically();
setInterval(saveReadingAutomatically, 5000);

let sensorChart = null;

function displaySensorChart(history) {
    const canvas = document.getElementById("sensorHistoryChart");

    if (!canvas || typeof Chart === "undefined") {
        console.error("Chart.js or graph canvas is missing.");
        return;
    }

    const records = [...history].reverse();

    const labels = records.map(record => record.recorded_at);

    const temperatures = records.map(record =>
        Number(record.temperature)
    );

    const humidities = records.map(record =>
        Number(record.humidity)
    );

    if (sensorChart) {
        sensorChart.destroy();
    }

    sensorChart = new Chart(canvas, {
        type: "line",

        data: {
            labels: labels,

            datasets: [
                {
                    label: "Temperature (°C)",
                    data: temperatures,
                    borderColor: "red",
                    tension: 0.3
                },
                {
                    label: "Humidity (%)",
                    data: humidities,
                    borderColor: "blue",
                    tension: 0.3
                }
            ]
        },

        options: {
            responsive: true,
            maintainAspectRatio: false,

            scales: {
                x: {
                    title: {
                        display: true,
                        text: "Date and Time"
                    }
                },

                y: {
                    beginAtZero: true,
                    title: {
                        display: true,
                        text: "Reading"
                    }
                }
            }
        }
    });
}

async function downloadSensorHistory() {
    try {
        const response = await fetch("/api/history");

        if (!response.ok) {
            throw new Error("Unable to fetch sensor history.");
        }

        const data = await response.json();

        if (!data.history || data.history.length === 0) {
            alert("No sensor records available to download.");
            return;
        }

        const headers = [
            "Temperature (C)",
            "Humidity (%)",
            "Location",
            "Date and Time"
        ];

        const rows = data.history.map(record => [
            record.temperature,
            record.humidity,
            record.location,
            record.recorded_at
        ]);

        const csvContent = [headers, ...rows]
            .map(row =>
                row.map(value =>
                    '"' + String(value ?? "").replace(/"/g, '""') + '"'
                ).join(",")
            )
            .join("\n");

        const blob = new Blob(
            ["\uFEFF" + csvContent],
            { type: "text/csv;charset=utf-8;" }
        );

        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        link.download = "Cold_Storage_Sensor_History.csv";

        document.body.appendChild(link);
        link.click();
        link.remove();

        URL.revokeObjectURL(url);

    } catch (error) {
        console.error("Download error:", error);
        alert("Unable to download the history report.");
    }
}
