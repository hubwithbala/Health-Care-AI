document.addEventListener('DOMContentLoaded', () => {
    console.log('App Initialized');

    // DOM Elements
    const form = document.getElementById('symptoms-form');
    const resultsDiv = document.getElementById('results');
    const sosButton = document.getElementById('sos-button');
    const themeToggle = document.getElementById('theme-toggle');
    const locationStatus = document.getElementById('location-status');
    const analyzeButton = document.getElementById('analyze-button');
    const mapDiv = document.getElementById('map');
    
    // SOS Modal Elements
    const sosModal = document.getElementById('sos-modal');
    // Note: Ensure your close button in HTML has class="close-button" or id="sos-close-x"
    const sosCloseX = document.getElementById('sos-close-x') || document.querySelector('.close-button'); 
    const cancelSosButton = document.getElementById('cancel-sos-button');
    const sendSosNowButton = document.getElementById('send-sos-now-button');
    const sosTimerSpan = document.getElementById('sos-timer');

    // SOS Success Modal Elements
    const sosSuccessModal = document.getElementById('sos-success-modal');
    const sosSuccessMessage = document.getElementById('sos-success-message');
    const sosSuccessCloseBtn = document.getElementById('sos-success-close-btn');

    let userLocation = { latitude: null, longitude: null };
    let map = null;
    let sosTimer;
    let sosCountdown;

    // --- 1. Location Logic ---
    function getLocation() {
        console.log('Requesting location...');
        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition((position) => {
                userLocation.latitude = position.coords.latitude;
                userLocation.longitude = position.coords.longitude;
                console.log('Location acquired:', userLocation);
                
                if(locationStatus) {
                    locationStatus.textContent = 'Location acquired.';
                    locationStatus.style.color = '#28a745';
                }
                if(analyzeButton) {
                    analyzeButton.disabled = false;
                    analyzeButton.textContent = "Analyze Symptoms";
                }
            }, (error) => {
                console.error('Location Error:', error.message);
                if(locationStatus) {
                    locationStatus.textContent = `Error: ${error.message}. Location required.`;
                    locationStatus.style.color = '#dc3545';
                }
            });
        } else {
            if(locationStatus) locationStatus.textContent = 'Geolocation not supported.';
        }
    }
    getLocation();

    // --- 2. Theme Logic ---
    if (themeToggle) {
        themeToggle.addEventListener('change', () => {
            document.body.classList.toggle('dark-mode');
            localStorage.setItem('theme', document.body.classList.contains('dark-mode') ? 'dark' : 'light');
        });
        if (localStorage.getItem('theme') === 'dark') {
            document.body.classList.add('dark-mode');
            themeToggle.checked = true;
        }
    }

    // --- 3. Analyze Symptoms Logic ---
    if (form) {
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            console.log('Form submitted');
            
            if(!resultsDiv) return;

            // Clear previous results and show loading spinner
            resultsDiv.innerHTML = `
                <div style="text-align:center; padding: 20px;">
                    <i class="fa-solid fa-spinner fa-spin" style="font-size: 24px; color: #1877f2;"></i>
                    <p>Analyzing symptoms and scanning nearby locations...</p>
                </div>`;
            
            if(mapDiv) mapDiv.style.display = 'none';
            if(map) { map.remove(); map = null; }

            const formData = new FormData(form);
            const symptoms = formData.get('symptoms');

            if (!userLocation.latitude) {
                resultsDiv.innerHTML = `<p class="error">Location is missing. Please allow location access.</p>`;
                return;
            }

            try {
                // Setup abort controller for timeout (15 seconds for frontend fetch)
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 15000);

                const response = await fetch('/predict', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        symptoms: symptoms,
                        latitude: userLocation.latitude,
                        longitude: userLocation.longitude
                    }),
                    signal: controller.signal
                });
                clearTimeout(timeoutId);

                const data = await response.json();
                console.log('Prediction Data:', data);

                if (response.status !== 200) {
                    throw new Error(data.error || `Server error: ${response.status}`);
                }

                // Display Classification Results
                let htmlContent = `
                    <div style="margin-bottom: 20px;">
                        <h3 style="color: #1877f2; margin-bottom: 10px;">${data.classification}</h3>
                        <p style="font-size: 1.1em; line-height: 1.5;">${data.recommendation}</p>
                    </div>
                `;

                resultsDiv.innerHTML = htmlContent;

                // --- MAP / FALLBACK LOGIC ---
                // Case A: The server found specific places -> Show Map
                if (data.nearby_places && data.nearby_places.length > 0 && typeof L !== 'undefined') {
                    if(mapDiv) mapDiv.style.display = 'block';
                    const places = data.nearby_places;
                    
                    // Initialize Leaflet Map
                    map = L.map('map').setView([places[0].lat, places[0].lon], 13);
                    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                        maxZoom: 19,
                        attribution: '© OpenStreetMap'
                    }).addTo(map);
                    
                    places.forEach(place => {
                        const marker = L.marker([place.lat, place.lon]).addTo(map);
                        marker.bindPopup(`
                            <b>${place.name}</b><br>
                            <a href="https://www.google.com/maps/dir/?api=1&origin=${userLocation.latitude},${userLocation.longitude}&destination=${place.lat},${place.lon}" target="_blank" style="color: #1877f2; text-decoration: none;">
                                <i class="fa-solid fa-diamond-turn-right"></i> Get Directions
                            </a>
                        `);
                    });
                    
                    resultsDiv.innerHTML += `<p style="margin-top:10px; font-size: 0.9em; color: #666;">Found ${places.length} nearby ${data.place_type}s.</p>`;
                
                // Case B: No places found or API timed out -> Show Google Maps Fallback
                } else if (data.place_type) {
                    const searchUrl = `https://www.google.com/maps/search/${data.place_type}/@${userLocation.latitude},${userLocation.longitude},14z`;
                    
                    resultsDiv.innerHTML += `
                        <div style="background-color: #fff3cd; color: #856404; padding: 15px; border-radius: 8px; border: 1px solid #ffeeba; margin-top: 20px;">
                            <p style="margin: 0 0 10px 0;"><strong>Specific locations not loaded.</strong></p>
                            <a href="${searchUrl}" target="_blank" class="btn-primary" style="text-decoration: none; display: inline-block; padding: 10px 20px; font-size: 16px; width: auto; background: #1877f2; color: white; border: none;">
                                <i class="fa-solid fa-map-location-dot"></i> Find Nearby ${data.place_type}s on Google Maps
                            </a>
                        </div>
                    `;
                }

            } catch (error) {
                console.error('Analysis Error:', error);
                if (error.name === 'AbortError') {
                    resultsDiv.innerHTML = `<p style="color:orange;"><strong>Request timed out.</strong> The server took too long. Please check your internet connection.</p>`;
                } else {
                    resultsDiv.innerHTML = `<p style="color:red;"><strong>Error:</strong> ${error.message}</p>`;
                }
            }
        });
    }

    // --- 4. SOS Logic ---
    function openSosModal() {
        if(sosModal) sosModal.style.display = 'block';
        let timeLeft = 7;
        if(sosTimerSpan) sosTimerSpan.textContent = timeLeft;

        if(sosCountdown) clearInterval(sosCountdown);

        sosCountdown = setInterval(() => {
            timeLeft--;
            if(sosTimerSpan) sosTimerSpan.textContent = timeLeft;
            if (timeLeft <= 0) {
                clearInterval(sosCountdown);
                sendSosSignal();
            }
        }, 1000);
    }

    function closeSosModal() {
        if(sosCountdown) clearInterval(sosCountdown);
        if(sosModal) sosModal.style.display = 'none';
    }

    async function sendSosSignal() {
        closeSosModal();
        if (!userLocation.latitude) {
            alert("Cannot send SOS: Location not found.");
            return;
        }
        try {
            const response = await fetch('/sos', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ latitude: userLocation.latitude, longitude: userLocation.longitude })
            });
            const data = await response.json();
            
            // Show Success Modal if available, else alert
            if(sosSuccessModal) {
                if(sosSuccessMessage) sosSuccessMessage.textContent = data.message;
                sosSuccessModal.style.display = 'block';
            } else {
                alert(data.message);
            }
        } catch (error) {
            alert("Error sending SOS: " + error.message);
        }
    }

    if (sosButton) sosButton.addEventListener('click', openSosModal);
    
    // Attach close handlers if elements exist
    if (sosCloseX) sosCloseX.addEventListener('click', closeSosModal);
    if (cancelSosButton) cancelSosButton.addEventListener('click', closeSosModal);
    if (sendSosNowButton) sendSosNowButton.addEventListener('click', () => {
        clearInterval(sosCountdown);
        sendSosSignal();
    });
    if (sosSuccessCloseBtn) sosSuccessCloseBtn.addEventListener('click', () => {
        if(sosSuccessModal) sosSuccessModal.style.display = 'none';
    });

    // Close modals on outside click
    window.onclick = function(event) {
        if (event.target === sosModal) closeSosModal();
        if (event.target === sosSuccessModal) sosSuccessModal.style.display = 'none';
    }
});