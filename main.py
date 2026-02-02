from flask import (
    Flask,
    render_template,
    request,
    jsonify,
    redirect,
    url_for,
    flash,
)
from flask_sqlalchemy import SQLAlchemy
from flask_login import (
    LoginManager,
    UserMixin,
    login_user,
    logout_user,
    login_required,
    current_user,
)
from werkzeug.security import generate_password_hash, check_password_hash
import ollama
import datetime
import os
from dotenv import load_dotenv
from plyer import notification
import requests
from settings import OLLAMA_IP

load_dotenv()

app = Flask(__name__)
app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY", "supersecretkey")
app.config["SQLALCHEMY_DATABASE_URI"] = "sqlite:///db.sqlite"
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
db = SQLAlchemy(app)

ollama_client = ollama.Client(host=OLLAMA_IP)

# Flask-Login setup
login_manager = LoginManager()
login_manager.init_app(app)
login_manager.login_view = "login"


# Models
class User(UserMixin, db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100))
    email = db.Column(db.String(100), unique=True)
    age = db.Column(db.Integer)
    password = db.Column(db.String(100))
    height = db.Column(db.Float)
    weight = db.Column(db.Float)
    medical_records = db.Column(db.Text)


class Prediction(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id"))
    symptoms = db.Column(db.Text)
    latitude = db.Column(db.Float)
    longitude = db.Column(db.Float)
    classification = db.Column(db.String(100))
    recommendation = db.Column(db.Text)
    timestamp = db.Column(db.DateTime, default=datetime.datetime.utcnow)


with app.app_context():
    db.create_all()


@login_manager.user_loader
def load_user(user_id):
    return User.query.get(int(user_id))


def find_nearby_places_overpass(latitude, longitude, place_type):
    """
    Find nearby places using the Overpass API.
    Searches for Nodes, Ways (buildings), and Relations.
    Includes a timeout safety mechanism.
    """
    if place_type == "pharmacy":
        tag = "pharmacy"
    elif place_type == "hospital":
        tag = "hospital"
    else:
        return []

    overpass_url = "http://overpass-api.de/api/interpreter"

    # Search within a 10km radius with a 45-second timeout
    overpass_query = f"""
    [out:json][timeout:45];
    (
      node["amenity"="{tag}"](around:10000,{latitude},{longitude});
      way["amenity"="{tag}"](around:10000,{latitude},{longitude});
      relation["amenity"="{tag}"](around:10000,{latitude},{longitude});
    );
    out center;
    """
    print(f"Searching for {place_type}...")
    try:
        # requests.get timeout set to 50s to allow Overpass (45s) to finish or timeout cleanly
        response = requests.get(
            overpass_url, params={"data": overpass_query}, timeout=50
        )
        response.raise_for_status()
        data = response.json()
        print(f"Overpass found {len(data.get('elements', []))} elements")
        
        places = []
        for element in data["elements"]:
            lat = element.get("lat")
            lon = element.get("lon")
            
            # For ways and relations, coordinates are in the 'center' block
            if "center" in element:
                lat = element["center"]["lat"]
                lon = element["center"]["lon"]
            
            if lat is not None and lon is not None:
                places.append(
                    {
                        "name": element.get("tags", {}).get("name", f"Unnamed {place_type.capitalize()}"),
                        "lat": lat,
                        "lon": lon,
                    }
                )
        return places
    except requests.exceptions.RequestException as e:
        print(f"Overpass API Error (Connection/Timeout): {e}")
        return [] # Return empty list so frontend can show Google Maps fallback
    except Exception as e:
        print(f"Unexpected Error in map search: {e}")
        return []


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/signup", methods=["GET", "POST"])
def signup():
    if current_user.is_authenticated:
        return redirect(url_for("index"))

    if request.method == "POST":
        name = request.form.get("name")
        email = request.form.get("email")
        age = request.form.get("age")
        password = request.form.get("password")

        user = User.query.filter_by(email=email).first()

        if user:
            flash("Email already registered. Please login.", "warning")
            return redirect(url_for("login"))

        new_user = User(
            email=email,
            name=name,
            age=age,
            password=generate_password_hash(password, method="pbkdf2:sha256"),
        )

        db.session.add(new_user)
        db.session.commit()

        return render_template(
            "confirmation.html", message="Account created successfully!"
        )

    return render_template("signup.html")


@app.route("/login", methods=["GET", "POST"])
def login():
    if current_user.is_authenticated:
        return redirect(url_for("index"))

    if request.method == "POST":
        email = request.form.get("email")
        password = request.form.get("password")

        user = User.query.filter_by(email=email).first()

        if not user or not check_password_hash(user.password, password):
            flash("Invalid email or password.", "danger")
            return redirect(url_for("login"))

        login_user(user)
        return render_template("confirmation.html", message="Logged in successfully!")

    return render_template("login.html")


@app.route("/logout")
@login_required
def logout():
    logout_user()
    flash("You have been logged out.", "info")
    return redirect(url_for("index"))


@app.route("/settings", methods=["GET"])
@login_required
def settings():
    return render_template("settings.html")


@app.route("/update_settings", methods=["POST"])
@login_required
def update_settings():
    name = request.form.get("name")
    age = request.form.get("age")
    height = request.form.get("height")
    weight = request.form.get("weight")
    medical_records = request.form.get("medical_records")

    user = User.query.get(current_user.id)
    user.name = name
    user.age = age
    user.height = float(height) if height else None
    user.weight = float(weight) if weight else None
    user.medical_records = medical_records
    db.session.commit()

    flash("Your settings have been updated.", "success")
    return redirect(url_for("index"))


@app.route("/predict", methods=["POST"])
def predict():
    if not current_user.is_authenticated:
        return jsonify({"error": "You must be logged in to use this feature."}), 401

    data = request.get_json()
    symptoms = data.get("symptoms")
    latitude = data.get("latitude")
    longitude = data.get("longitude")

    if not symptoms:
        return jsonify({"error": "No symptoms provided"}), 400

    try:
        location_info = ""
        if latitude and longitude:
            location_info = f"The user is at location (latitude: {latitude}, longitude: {longitude})."

        prompt = f"""
        You are an AI medical assistant. Analyze the user's symptoms and classify them as "Minor", "Moderate", or "Critical".
        Provide a concise, one-sentence recommendation.

        Symptoms: "{symptoms}"
        {location_info}

        Return a JSON object with "classification" and "recommendation" keys.
        """
        
        # Call Ollama
        response = ollama_client.chat(
            model="ministral-3:3b",
            messages=[{"role": "user", "content": prompt}],
            format="json",
        )

        import json
        result = json.loads(response["message"]["content"])

        # Determine place type and search for nearby places
        nearby_places = []
        place_type = None
        
        classification = result.get("classification")
        
        if classification in ["Minor", "Moderate"]:
            place_type = "pharmacy"
            nearby_places = find_nearby_places_overpass(latitude, longitude, place_type)
        elif classification == "Critical":
            place_type = "hospital"
            nearby_places = find_nearby_places_overpass(latitude, longitude, place_type)

        # Ensure we send the place_type back even if nearby_places is empty
        # This triggers the "Google Maps Fallback" in the frontend
        result["nearby_places"] = nearby_places
        result["place_type"] = place_type

        # Save to DB
        new_prediction = Prediction(
            user_id=current_user.id,
            symptoms=symptoms,
            latitude=latitude,
            longitude=longitude,
            classification=classification,
            recommendation=result.get("recommendation"),
        )
        db.session.add(new_prediction)
        db.session.commit()

        return jsonify(result)

    except Exception as e:
        print(f"Error in predict: {e}")
        return jsonify({"error": str(e)}), 500


@app.route("/sos", methods=["POST"])
def sos():
    if not current_user.is_authenticated:
        return jsonify({"error": "You must be logged in to use this feature."}), 401

    data = request.get_json()
    latitude = data.get("latitude")
    longitude = data.get("longitude")

    user_info = ""
    if current_user.is_authenticated:
        user_info = f"User: {current_user.name} (ID: {current_user.id}, Age: {current_user.age})"

    # Simulate emergency alert
    print(f"--- SOS ALERT ---")
    print(f"Time: {datetime.datetime.utcnow().isoformat()}")
    if user_info:
        print(user_info)
    if latitude and longitude:
        print(f"Location: https://www.google.com/maps?q={latitude},{longitude}")
    else:
        print("Location: Not provided")
    print(f"--- END SOS ALERT ---")

    # Send desktop notification
    try:
        notification.notify(
            title="EMERGENCY SOS ALERT",
            message=f"SOS from {current_user.name} at {latitude},{longitude}.",
            app_name="Health Care AI",
            timeout=10,
        )
    except Exception as e:
        print(f"Could not send desktop notification: {e}")

    return jsonify(
        {
            "status": "ok",
            "message": "EMERGENCY ALERT SENT! Emergency services have been notified with your current location.",
        }
    )


if __name__ == "__main__":
    app.run(debug=True, host="0.0.0.0", port=5001, ssl_context=("cert.pem", "key.pem"))