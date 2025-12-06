class RAGChatbot {
    constructor() {
        this.currentDocId = null;
        this.isApiAvailable = false;
        this.documents = [];
        this.messages = [];
        this.init();
    }

    init() {
        this.setupEventListeners();
        this.checkApiStatus();
        this.loadFromStorage();
    }

    setupEventListeners() {
        // File upload
        const fileInput = document.getElementById('fileInput');
        const uploadZone = document.getElementById('uploadZone');

        fileInput.addEventListener('change', (e) => {
            if (e.target.files.length > 0) {
                this.handleFileUpload(e.target.files[0]);
            }
        });

        // Drag and drop
        uploadZone.addEventListener('dragover', (e) => {
            e.preventDefault();
            uploadZone.classList.add('dragover');
        });

        uploadZone.addEventListener('dragleave', (e) => {
            e.preventDefault();
            uploadZone.classList.remove('dragover');
        });

        uploadZone.addEventListener('drop', (e) => {
            e.preventDefault();
            uploadZone.classList.remove('dragover');
            if (e.dataTransfer.files.length > 0) {
                this.handleFileUpload(e.dataTransfer.files[0]);
            }
        });

        // Message sending
        const messageInput = document.getElementById('messageInput');
        const sendButton = document.getElementById('sendButton');

        sendButton.addEventListener('click', () => this.sendMessage());
        messageInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.sendMessage();
            }
        });
    }

    async checkApiStatus() {
        try {
            const response = await fetch('/health');
            const data = await response.json();
            this.isApiAvailable = data.backend_status === 'online';
            this.updateApiStatus();
        } catch (error) {
            console.error('Health check failed:', error);
            this.isApiAvailable = false;
            this.updateApiStatus();
        }
    }

    updateApiStatus() {
        const statusElement = document.getElementById('apiStatus');
        if (this.isApiAvailable) {
            statusElement.innerHTML = '<i class="fas fa-circle"></i> API disponible';
            statusElement.className = 'api-status online';
        } else {
            statusElement.innerHTML = '<i class="fas fa-circle"></i> API non disponible';
            statusElement.className = 'api-status offline';
        }
    }

    async handleFileUpload(file) {
        if (file.type !== 'application/pdf') {
            alert('Veuillez sélectionner un fichier PDF');
            return;
        }

        this.showProgress();
        
        try {
            const formData = new FormData();
            formData.append('file', file);

            this.updateProgress(10, 'Préparation de l\'upload...');

            const response = await fetch('/upload', {
                method: 'POST',
                body: formData,
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || `Upload failed: ${response.status}`);
            }

            this.updateProgress(70, 'Traitement du PDF...');

            const data = await response.json();
            this.currentDocId = data.doc_id;
            
            this.addDocument(file.name, data.doc_id);
            this.enableChat();
            this.updateProgress(100, 'Upload réussi !');
            
            setTimeout(() => this.hideProgress(), 2000);
            
        } catch (error) {
            console.error('Upload error:', error);
            this.updateProgress(0, 'Erreur: ' + error.message);
            setTimeout(() => this.hideProgress(), 3000);
        }
    }

    showProgress() {
        const progressContainer = document.getElementById('progressContainer');
        progressContainer.style.display = 'block';
        this.updateProgress(0, 'Début de l\'upload...');
    }

    hideProgress() {
        const progressContainer = document.getElementById('progressContainer');
        progressContainer.style.display = 'none';
    }

    updateProgress(percent, text) {
        const progressFill = document.getElementById('progressFill');
        const progressText = document.getElementById('progressText');
        
        progressFill.style.width = `${percent}%`;
        progressText.textContent = text;
    }

    addDocument(filename, docId) {
        const document = {
            id: docId,
            name: filename,
            uploadDate: new Date().toISOString()  // ⚠️ Stocke comme string ISO
        };
        
        this.documents.push(document);
        this.updateDocumentsList();
        this.saveToStorage();
    }

    updateDocumentsList() {
        const documentsList = document.getElementById('documentsList');
        documentsList.innerHTML = '';

        if (this.documents.length === 0) {
            documentsList.innerHTML = '<p class="no-documents">Aucun document uploadé</p>';
            return;
        }

        this.documents.forEach(doc => {
            // ⚠️ Convertit la string ISO en Date pour l'affichage
            const uploadDate = new Date(doc.uploadDate);
            const documentItem = document.createElement('div');
            documentItem.className = 'document-item';
            documentItem.innerHTML = `
                <i class="fas fa-file-pdf document-icon"></i>
                <div class="document-info">
                    <div class="document-name">${doc.name}</div>
                    <div class="document-date">Uploadé le ${uploadDate.toLocaleDateString()}</div>
                </div>
                <i class="fas fa-check-circle" style="color: #4CAF50;"></i>
            `;
            documentsList.appendChild(documentItem);
        });
    }

    enableChat() {
        const messageInput = document.getElementById('messageInput');
        const sendButton = document.getElementById('sendButton');
        const inputHelp = document.getElementById('inputHelp');

        messageInput.disabled = false;
        sendButton.disabled = false;
        inputHelp.textContent = 'Appuyez sur Entrée pour envoyer, Shift+Entrée pour une nouvelle ligne';
    }

    async sendMessage() {
        const messageInput = document.getElementById('messageInput');
        const message = messageInput.value.trim();

        if (!message || !this.currentDocId) return;

        // Add user message
        this.addMessage('user', message);
        messageInput.value = '';

        // Show typing indicator
        this.showTypingIndicator();

        try {
            const response = await fetch('/chat', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    doc_id: this.currentDocId,
                    question: message,
                    history: this.messages.slice(-6).map(msg => ({
                        role: msg.role,
                        content: msg.content
                    }))
                }),
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || `Chat failed: ${response.status}`);
            }

            const data = await response.json();
            
            // Remove typing indicator
            this.hideTypingIndicator();
            
            // Add assistant message
            this.addMessage('assistant', data.answer, data.sources);

        } catch (error) {
            console.error('Chat error:', error);
            this.hideTypingIndicator();
            this.addMessage('assistant', 'Désolé, une erreur est survenue. Veuillez réessayer.');
        }
    }

    addMessage(role, content, sources = null) {
        const message = {
            id: Date.now().toString(),
            role: role,
            content: content,
            timestamp: new Date(),  // ⚠️ Stocke l'objet Date
            sources: sources
        };
        
        this.messages.push(message);
        this.updateMessagesDisplay();
        this.saveToStorage();
    }

    updateMessagesDisplay() {
        const messagesContainer = document.getElementById('messagesContainer');
        
        // Clear container
        messagesContainer.innerHTML = '';

        if (this.messages.length === 0) {
            messagesContainer.innerHTML = `
                <div class="welcome-message">
                    <i class="fas fa-robot welcome-icon"></i>
                    <h3>Bienvenue dans RAG Chatbot</h3>
                    <p>Uploader un PDF et posez vos questions pour obtenir des réponses basées sur votre contenu.</p>
                </div>
            `;
            return;
        }

        this.messages.forEach(message => {
            const messageElement = document.createElement('div');
            messageElement.className = `message ${message.role}`;

            let bubbleContent = message.content;
            
            if (message.sources && message.sources.length > 0) {
                bubbleContent += `<div class="sources"><strong>Sources:</strong>`;
                message.sources.forEach(src => {
                    bubbleContent += `<div class="source-item">Page ${src.page_number}: ${src.snippet}</div>`;
                });
                bubbleContent += `</div>`;
            }

            // ⚠️ S'assure que timestamp est un objet Date pour l'affichage
            const timestamp = message.timestamp instanceof Date ? message.timestamp : new Date(message.timestamp);
            
            messageElement.innerHTML = `
                <div class="message-bubble">
                    ${bubbleContent}
                    <div class="message-time">${timestamp.toLocaleTimeString()}</div>
                </div>
            `;

            messagesContainer.appendChild(messageElement);
        });
        
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }

    showTypingIndicator() {
        const messagesContainer = document.getElementById('messagesContainer');
        const typingElement = document.createElement('div');
        typingElement.className = 'message assistant';
        typingElement.id = 'typingIndicator';
        typingElement.innerHTML = `
            <div class="message-bubble">
                <div class="typing-indicator">
                    <div class="typing-dot"></div>
                    <div class="typing-dot"></div>
                    <div class="typing-dot"></div>
                </div>
            </div>
        `;
        messagesContainer.appendChild(typingElement);
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }

    hideTypingIndicator() {
        const typingIndicator = document.getElementById('typingIndicator');
        if (typingIndicator) {
            typingIndicator.remove();
        }
    }

    saveToStorage() {
        // ⚠️ Convertit les Dates en strings pour le stockage
        const docsToSave = this.documents.map(doc => ({
            ...doc,
            uploadDate: typeof doc.uploadDate === 'string' ? doc.uploadDate : doc.uploadDate.toISOString()
        }));
        
        const messagesToSave = this.messages.map(msg => ({
            ...msg,
            timestamp: msg.timestamp.toISOString()  // ⚠️ Stocke comme string ISO
        }));
        
        localStorage.setItem('rag_documents', JSON.stringify(docsToSave));
        localStorage.setItem('rag_messages', JSON.stringify(messagesToSave));
        localStorage.setItem('rag_currentDoc', this.currentDocId);
    }

    loadFromStorage() {
        try {
            const savedDocs = localStorage.getItem('rag_documents');
            const savedMessages = localStorage.getItem('rag_messages');
            const savedCurrentDoc = localStorage.getItem('rag_currentDoc');

            if (savedDocs) {
                this.documents = JSON.parse(savedDocs);
                this.updateDocumentsList();
            }

            if (savedMessages) {
                this.messages = JSON.parse(savedMessages);
                // ⚠️ Convertit les timestamps strings en Dates
                this.messages.forEach(msg => {
                    msg.timestamp = new Date(msg.timestamp);
                });
                this.updateMessagesDisplay();
            }

            if (savedCurrentDoc) {
                this.currentDocId = savedCurrentDoc;
                this.enableChat();
            }
        } catch (error) {
            console.error('Error loading from storage:', error);
        }
    }
}

// Initialize the chatbot when the page loads
document.addEventListener('DOMContentLoaded', () => {
    new RAGChatbot();
});