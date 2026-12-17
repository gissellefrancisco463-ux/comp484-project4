"use strict";

//HTML elements used throughout quiz
const ui = {
    map: document.getElementById("map"),
    mapMessage: document.getElementById("map-message"),
    mapStatus: document.getElementById("map-status"),
    phase: document.getElementById("phase"),
    target: document.getElementById("target"),
    feedback: document.getElementById("feedback"),
    action: document.getElementById("action"),
    history: document.getElementById("answer-history"),
    round: document.getElementById("round"),
    score: document.getElementById("score"),
    time: document.getElementById("time"),
    best: document.getElementById("best")
};

//variables used to keep track of quiz
const revealedAreas = [];
let roundIndex = 0;
let correctAnswers = 0;
let gameState = "loading";
let startTime = 0;
let timerId;
let bestScoreKey;
let personalBest;

//convert milliseconds into a minutes:seconds format
function formatTime(milliseconds) {
    const totalSeconds = Math.floor(milliseconds / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = String(totalSeconds % 60).padStart(2, "0");

    return `${minutes}:${seconds}`;
}

//retrieve the users personal best score from localStorage
function readBestScore() {
    try {
        return JSON.parse(localStorage.getItem(bestScoreKey));
    } catch {
        return null;
    }
}

//display the user's personal best score and completion time
function showBestScore() {
    ui.best.textContent = personalBest
        ? `${personalBest.score} / ${LOCATIONS.length} · ${formatTime(personalBest.elapsed)}`
        : "—";
}

//start a new quiz and reset previous quiz
function startQuiz() {
    // remove previously revealed aread from map
    for (const area of revealedAreas) {
        area.setMap(null);
    }
    //clear the revealed aread and answer history
    revealedAreas.length = 0;
    ui.history.replaceChildren();
    //reset the round, score, and timer
    roundIndex = 0;
    correctAnswers = 0;
    ui.score.textContent = `0 / ${LOCATIONS.length}`;
    ui.time.textContent = "0:00";
    //record the starting time of the quiz
    startTime = performance.now();
    //update the display timer 
    timerId = window.setInterval(() => {
        ui.time.textContent = formatTime(performance.now() - startTime);
    }, 200);
    //display the first location
    showRound();
}

//display the current location that the user needs to find
function showRound() {
    const location = LOCATIONS[roundIndex];
    //update the quiz state and round information
    gameState = "guessing";
    ui.round.textContent = `${roundIndex + 1} / ${LOCATIONS.length}`;
    ui.phase.textContent = "FIND THIS LOCATION";
    ui.target.textContent = `Where is ${location.name}?`;
    ui.target.focus();
    //reset the feedback from previous round
    ui.feedback.textContent = "Double-click your guess on the map.";
    delete ui.feedback.dataset.result;
    //disable the next locaiton until user guesses
    ui.action.textContent = "Next location";
    ui.action.disabled = true;
}

function submitGuess(event, map) {
    if (gameState !== "guessing" || !event.latLng) return;

    // Lock the round so extra double-clicks cannot count as more guesses.
    gameState = "review";

    const location = LOCATIONS[roundIndex];
    const answerArea = new google.maps.Polygon({
        paths: location.path,
        clickable: false,
        strokeWeight: 3,
        fillOpacity: 0.35
    });

    const correct = google.maps.geometry.poly.containsLocation(
        event.latLng,
        answerArea
    );

    const color = correct ? "#15803d" : "#dc2626";
    answerArea.setOptions({
        strokeColor: color,
        fillColor: color
    });

    // Reveal the answer area and keep it visible for the rest of the quiz.
    answerArea.setMap(map);
    revealedAreas.push(answerArea);
    
    if (correct) {
        correctAnswers++;
    }

    ui.score.textContent = `${correctAnswers} / ${LOCATIONS.length}`;
    ui.feedback.dataset.result = correct ? "correct" : "wrong";
    ui.feedback.textContent = correct
        ? "Correct! The green area shows the location."
        : "Incorrect. The red area shows the correct location.";

    const result = document.createElement("li");
    result.textContent = `${location.name} — ${correct ? "Correct" : "Incorrect"}`;
    ui.history.append(result);

    ui.action.disabled = false;

    if (roundIndex === LOCATIONS.length - 1) {
        finishQuiz();
    }
}

function finishQuiz() {
    gameState = "finished";
    window.clearInterval(timerId);

    const elapsed = performance.now() - startTime;
    const incorrectAnswers = LOCATIONS.length - correctAnswers;
    const isNewBest = !personalBest ||
        correctAnswers > personalBest.score ||
        (correctAnswers === personalBest.score && elapsed < personalBest.elapsed);

    if (isNewBest) {
        personalBest = { score: correctAnswers, elapsed };

        try {
            localStorage.setItem(bestScoreKey, JSON.stringify(personalBest));
        } catch {
            // The best score stays available for this visit.
        }

        showBestScore();
    }

    ui.time.textContent = formatTime(elapsed);
    ui.phase.textContent = isNewBest ? "NEW PERSONAL BEST" : "QUIZ COMPLETE";
    ui.target.textContent = `${correctAnswers} correct, ${incorrectAnswers} incorrect`;
    ui.feedback.textContent += ` Total time ${formatTime(elapsed)}.`;
    ui.target.focus();
    ui.action.textContent = "Play again";
}

ui.action.addEventListener("click", () => {
    if (gameState === "ready" || gameState === "finished") {
        startQuiz();
    } else if (gameState === "review") {
        roundIndex++;
        showRound();
    }
});

function showMapError(message) {
    gameState = "error";
    window.clearInterval(timerId);
    ui.action.disabled = true;
    ui.mapStatus.textContent = message;
    ui.mapMessage.hidden = false;
}

function initMap() {
    if (gameState !== "loading") return;

    const map = new google.maps.Map(ui.map, {
        center: { lat: 34.241, lng: -118.529 },
        zoom: 16,
        mapTypeId: "satellite",
        disableDefaultUI: true,
        gestureHandling: "none",
        keyboardShortcuts: false,
        clickableIcons: false
    });

    // Fit all five answer areas into the initial view.
    const bounds = new google.maps.LatLngBounds();

    for (const location of LOCATIONS) {
        for (const corner of location.path) {
            bounds.extend(corner);
        }
    }

    map.fitBounds(bounds, 40);
    map.addListener("dblclick", (event) => submitGuess(event, map));

    ui.mapMessage.hidden = true;
    ui.action.disabled = false;
    gameState = "ready";
}

function loadGoogleMaps() {
    const key = typeof GOOGLE_MAPS_API_KEY === "string"
        ? GOOGLE_MAPS_API_KEY.trim()
        : "";

    if (!key || key === "PASTE_YOUR_API_KEY_HERE") {
        showMapError("Add your Google Maps API key in config.js.");
        return;
    }

    const hasValidLocations = typeof LOCATIONS !== "undefined" &&
        Array.isArray(LOCATIONS) &&
        LOCATIONS.length === 5 &&
        LOCATIONS.every((location) =>
            typeof location?.name === "string" &&
            location.name.trim() &&
            Array.isArray(location.path) &&
            location.path.length >= 3 &&
            location.path.every((corner) =>
                Number.isFinite(corner?.lat) && Number.isFinite(corner?.lng)
            )
        );

    if (!hasValidLocations) {
        showMapError("Add five locations with polygon coordinates in config.js.");
        return;
    }

    // Keep a separate best score if the list of locations changes.
    bestScoreKey = `csun-map-quiz:${JSON.stringify(LOCATIONS)}`;
    personalBest = readBestScore();
    showBestScore();

    const params = new URLSearchParams({
        key,
        callback: "initMap",
        libraries: "geometry",
        loading: "async"
    });

    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?${params}`;
    script.async = true;
    script.onerror = () => showMapError("Google Maps could not load. Try reloading the page.");
    document.head.append(script);
}

window.initMap = initMap;
window.gm_authFailure = () => {
    showMapError("Google Maps rejected the key. Check its API access and website restrictions.");
};

loadGoogleMaps();