#  Hackathon Project

This project is a web-based application built for the . It utilizes Flask for the backend and integrates with Ollama for AI capabilities.

## Prerequisites

Before running this project, ensure you have the following installed:

* **Python** (3.11 or higher)
* **uv** (An extremely fast Python package installer and resolver)
* **Ollama** (Running on your local machine or a network-accessible machine)

## Installation
2.  **Sync dependencies using uv:**
    This will create the virtual environment and install all required packages from `pyproject.toml`.
    ```bash
    uv sync
    ```

## Configuration

### Setting up Ollama IP
The application connects to an Ollama instance. You need to configure the IP address correctly.

1.  **Find your Ollama Host IP:**
    * Open a terminal (Command Prompt) on the machine running Ollama.
    * Type `ipconfig` (Windows) or `ifconfig` (Mac/Linux) to find your IPv4 address (e.g., `192.168.x.x`).

2.  **Update `settings.py`:**
    * Open the `settings.py` file in this project.
    * Locate the line `OLLAMA_IP = ...`
    * Replace the existing IP with the IP address you found in the previous step.

## Usage

1.  **First Run (Initialization):**
    Run the application once to ensure everything is set up, then stop it.
    ```bash
    uv run main.py
    ```
    *Press `Ctrl+C` to stop the server.*

2.  **Start the Server:**
    Run the application again to start the server.
    ```bash
    uv run main.py
    ```

3.  **Access the Application:**
    Open your web browser and navigate to:
    ```
    https://<YOUR_SYSTEM_IP>:5001
    ```
    *Replace `<YOUR_SYSTEM_IP>` with the IP address of the machine running this Flask server.*

## Project Structure

* `main.py`: The entry point for the Flask application.
* `settings.py`: Configuration settings (Ollama IP, etc.).
* `templates/`: HTML files for the frontend.
* `static/`: CSS and JavaScript files.
* `pyproject.toml`: Project dependencies and configuration managed by `uv`.