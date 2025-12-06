from flask import Flask, render_template, request, jsonify
import requests
import os
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)

# Configuration
BACKEND_URL = os.getenv("BACKEND_URL", "http://localhost:8000")
FLASK_ENV = os.getenv("FLASK_ENV", "development")

@app.route('/')
def index():
    """Page principale du chatbot"""
    return render_template('index.html')

@app.route('/upload', methods=['POST'])
def upload_pdf():
    """Endpoint pour uploader un PDF"""
    try:
        if 'file' not in request.files:
            return jsonify({'error': 'Aucun fichier fourni'}), 400
        
        file = request.files['file']
        if file.filename == '':
            return jsonify({'error': 'Aucun fichier sélectionné'}), 400
        
        if not file.filename.lower().endswith('.pdf'):
            return jsonify({'error': 'Le fichier doit être un PDF'}), 400
        
        # Vérifier la taille du fichier (max 10MB)
        file.seek(0, 2)  # Aller à la fin du fichier
        file_size = file.tell()  # Obtenir la taille
        file.seek(0)  # Revenir au début
        
        if file_size > 10 * 1024 * 1024:  # 10MB
            return jsonify({'error': 'Le fichier est trop volumineux (max 10MB)'}), 400
        
        # Envoyer le fichier au backend FastAPI
        files = {'file': (file.filename, file.stream, 'application/pdf')}
        response = requests.post(
            f"{BACKEND_URL}/upload-pdf", 
            files=files,
            timeout=60  # 60 secondes timeout
        )
        
        if response.status_code == 200:
            data = response.json()
            return jsonify({
                'success': True,
                'doc_id': data['doc_id'],
                'filename': data['filename'],
                'message': data['message']
            })
        else:
            return jsonify({'error': response.json().get('detail', 'Erreur lors de l\'upload')}), response.status_code
            
    except requests.exceptions.Timeout:
        return jsonify({'error': 'Le serveur met trop de temps à répondre'}), 504
    except requests.exceptions.ConnectionError:
        return jsonify({'error': 'Impossible de se connecter au serveur backend'}), 503
    except Exception as e:
        if FLASK_ENV == "development":
            return jsonify({'error': f'Erreur serveur: {str(e)}'}), 500
        else:
            return jsonify({'error': 'Une erreur interne est survenue'}), 500

@app.route('/chat', methods=['POST'])
def chat():
    """Endpoint pour envoyer un message au chatbot"""
    try:
        data = request.json
        doc_id = data.get('doc_id')
        question = data.get('question')
        history = data.get('history', [])
        
        if not doc_id or not question:
            return jsonify({'error': 'doc_id et question sont requis'}), 400
        
        if len(question) > 1000:
            return jsonify({'error': 'La question est trop longue (max 1000 caractères)'}), 400
        
        # Envoyer la requête au backend FastAPI
        response = requests.post(
            f"{BACKEND_URL}/chat",
            json={
                'doc_id': doc_id,
                'question': question,
                'history': history
            },
            timeout=30
        )
        
        if response.status_code == 200:
            return jsonify(response.json())
        else:
            return jsonify({'error': response.json().get('detail', 'Erreur lors du chat')}), response.status_code
            
    except requests.exceptions.Timeout:
        return jsonify({'error': 'Le serveur met trop de temps à répondre'}), 504
    except requests.exceptions.ConnectionError:
        return jsonify({'error': 'Impossible de se connecter au serveur backend'}), 503
    except Exception as e:
        if FLASK_ENV == "development":
            return jsonify({'error': f'Erreur serveur: {str(e)}'}), 500
        else:
            return jsonify({'error': 'Une erreur interne est survenue'}), 500

@app.route('/health')
def health_check():
    """Vérifier l'état du backend"""
    try:
        response = requests.get(f"{BACKEND_URL}/health", timeout=5)
        return jsonify({
            'backend_status': 'online' if response.status_code == 200 else 'offline',
            'frontend_status': 'online'
        })
    except:
        return jsonify({
            'backend_status': 'offline',
            'frontend_status': 'online'
        })

if __name__ == '__main__':
    app.run(
        debug=(FLASK_ENV == "development"), 
        port=int(os.getenv("FLASK_PORT", 5000)), 
        host=os.getenv("FLASK_HOST", '0.0.0.0')
    )